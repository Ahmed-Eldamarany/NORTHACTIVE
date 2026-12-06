import crypto from 'node:crypto';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { AppError, BadRequestError, HTTP_STATUS, NotFoundError } from '@northactive/shared';
import { getPrismaClient, runInTenantContext } from '../../config/database.js';
import { env } from '../../config/env.js';
import { enqueueIngestionJob } from '../../config/queues.js';
import { deleteObject, getObject, putObject } from '../../config/storage.js';

const ALLOWED_EXTENSIONS = new Set(['.csv', '.xlsx', '.xls', '.pdf', '.json', '.txt']);

function serializeFileRecord(record) {
  if (!record) return null;
  return {
    ...record,
    sizeBytes: Number(record.sizeBytes)
  };
}

function sanitizeFilename(filename) {
  const base = path.basename(filename || 'upload.bin');
  return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180) || 'upload.bin';
}

function validateUploadFile(file) {
  if (!file || !file.buffer) {
    throw new BadRequestError('File upload is required under field "file"');
  }
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new BadRequestError(
      `Unsupported file extension "${ext || 'none'}". Allowed: ${Array.from(ALLOWED_EXTENSIONS).join(', ')}`
    );
  }
}

export class DataVaultService {
  /**
   * Uploads a file to MinIO and records its metadata in file_records under RLS.
   * Optionally queues an import job if `domain` is provided.
   */
  static async uploadFile(ctx, file, { domain = null, metadata = {} } = {}) {
    validateUploadFile(file);

    const fileId = crypto.randomUUID();
    const safeName = sanitizeFilename(file.originalname);
    const storageKey = `workspaces/${ctx.workspaceId}/files/${fileId}/${safeName}`;
    const bucket = env.S3_BUCKET;
    const checksumSha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

    const duplicate = await runInTenantContext(ctx, (tx) =>
      tx.fileRecord.findFirst({
        where: { checksumSha256, deletedAt: null },
        select: { id: true, originalFilename: true }
      })
    );
    if (duplicate) {
      throw new AppError(
        `Duplicate file: "${duplicate.originalFilename}" with identical content already exists in this workspace.`,
        HTTP_STATUS.CONFLICT,
        'DUPLICATE_FILE'
      );
    }

    await putObject({
      bucket,
      key: storageKey,
      body: file.buffer,
      contentType: file.mimetype || 'application/octet-stream',
      metadata: {
        workspaceId: ctx.workspaceId,
        fileId,
        checksumSha256
      }
    });

    try {
      const result = await runInTenantContext(ctx, async (tx) => {
        const createdFile = await tx.fileRecord.create({
          data: {
            id: fileId,
            workspaceId: ctx.workspaceId,
            originalFilename: file.originalname.slice(0, 255),
            storageKey,
            bucket,
            mimeType: (file.mimetype || 'application/octet-stream').slice(0, 100),
            sizeBytes: BigInt(file.size ?? file.buffer.length),
            checksumSha256,
            status: 'STORED',
            metadata
          }
        });

        let importJob = null;
        let rawJobSecret = null;

        if (domain) {
          rawJobSecret = crypto.randomBytes(32).toString('hex');
          const jobSecretHash = crypto.createHash('sha256').update(rawJobSecret).digest('hex');

          const rows = await tx.$queryRaw`
            INSERT INTO "public"."import_jobs" (
              "id",
              "workspace_id",
              "file_record_id",
              "domain",
              "status",
              "job_secret_hash",
              "job_secret_expires_at",
              "updated_at"
            )
            VALUES (
              gen_random_uuid(),
              ${ctx.workspaceId}::uuid,
              ${fileId}::uuid,
              ${domain}::"import_domain",
              'QUEUED'::"import_status",
              ${jobSecretHash},
              CURRENT_TIMESTAMP + interval '24 hours',
              CURRENT_TIMESTAMP
            )
            RETURNING
              "id",
              "workspace_id" AS "workspaceId",
              "file_record_id" AS "fileRecordId",
              "domain"::text AS "domain",
              "status"::text AS "status",
              "created_at" AS "createdAt"
          `;
          importJob = rows[0];
        }

        return { file: serializeFileRecord(createdFile), importJob, rawJobSecret };
      });

      if (result.importJob && result.rawJobSecret) {
        await enqueueIngestionJob({
          jobId: result.importJob.id,
          workspaceId: ctx.workspaceId,
          fileRecordId: result.file.id,
          domain: result.importJob.domain,
          jobSecret: result.rawJobSecret
        });
      }

      return {
        file: result.file,
        ...(result.importJob ? { importJob: result.importJob } : {})
      };
    } catch (err) {
      // Compensate MinIO upload if database persistence failed
      await deleteObject({ bucket, key: storageKey }).catch(() => {});
      if (err?.code === '42501' || err?.meta?.code === '42501') {
        throw new AppError('Insufficient permissions for this workspace', HTTP_STATUS.FORBIDDEN, 'FORBIDDEN');
      }
      throw err;
    }
  }

  /**
   * Lists non-deleted files in the pinned workspace (enforced by RLS).
   */
  static async listFiles(ctx) {
    const records = await runInTenantContext(ctx, (tx) =>
      tx.fileRecord.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' }
      })
    );
    return records.map(serializeFileRecord);
  }

  /**
   * Fetches file metadata by ID in the pinned workspace.
   */
  static async getFileById(ctx, fileId) {
    const record = await runInTenantContext(ctx, (tx) =>
      tx.fileRecord.findFirst({
        where: { id: fileId, deletedAt: null }
      })
    );
    if (!record) {
      throw new NotFoundError('File not found');
    }
    return serializeFileRecord(record);
  }

  /**
   * Streams a stored file from MinIO after verifying RLS access in PostgreSQL.
   */
  static async downloadFile(ctx, fileId) {
    const record = await this.getFileById(ctx, fileId);
    const s3Response = await getObject({
      bucket: record.bucket,
      key: record.storageKey
    });
    return { record, stream: s3Response.Body };
  }

  /**
   * Parses a stored CSV, Excel, JSON, or text file from MinIO for in-browser review.
   */
  static async previewFile(ctx, fileId, { sheet } = {}) {
    const { record, stream } = await this.downloadFile(ctx, fileId);
    const bytes = await stream.transformToByteArray();
    const buffer = Buffer.from(bytes);
    const ext = path.extname(record.originalFilename || '').toLowerCase();
    const MAX_PREVIEW_ROWS = 200;

    if (ext === '.xlsx' || ext === '.xls') {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheetNames = workbook.SheetNames || [];
      const activeSheet = sheet && sheetNames.includes(sheet) ? sheet : sheetNames[0];
      if (!activeSheet) {
        return {
          kind: 'table',
          fileId: record.id,
          fileName: record.originalFilename,
          mimeType: record.mimeType,
          sizeBytes: record.sizeBytes,
          sheetNames: [],
          activeSheet: null,
          headers: [],
          rows: [],
          totalRows: 0
        };
      }
      const ws = workbook.Sheets[activeSheet];
      const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
      const nonEmpty = matrix.filter((r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== ''));
      const headers = (nonEmpty[0] || []).map((cell, idx) => String(cell ?? '').trim() || `Column ${idx + 1}`);
      const bodyRows = nonEmpty.slice(1);
      return {
        kind: 'table',
        fileId: record.id,
        fileName: record.originalFilename,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        sheetNames,
        activeSheet,
        headers,
        rows: bodyRows.slice(0, MAX_PREVIEW_ROWS).map((r) => headers.map((_, idx) => String(r[idx] ?? ''))),
        totalRows: bodyRows.length
      };
    }

    if (ext === '.csv') {
      const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
      const wb = XLSX.read(text, { type: 'string' });
      const firstSheet = wb.SheetNames[0];
      const matrix = firstSheet ? XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { header: 1, defval: '' }) : [];
      const nonEmpty = matrix.filter((r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== ''));
      const headers = (nonEmpty[0] || []).map((cell, idx) => String(cell ?? '').trim() || `Column ${idx + 1}`);
      const bodyRows = nonEmpty.slice(1);
      return {
        kind: 'table',
        fileId: record.id,
        fileName: record.originalFilename,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        sheetNames: [],
        activeSheet: null,
        headers,
        rows: bodyRows.slice(0, MAX_PREVIEW_ROWS).map((r) => headers.map((_, idx) => String(r[idx] ?? ''))),
        totalRows: bodyRows.length
      };
    }

    if (ext === '.json') {
      const raw = buffer.toString('utf8');
      try {
        const parsed = JSON.parse(raw);
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        if (arr.length > 0 && typeof arr[0] === 'object' && arr[0] !== null) {
          const headers = Object.keys(arr[0]);
          const rows = arr.slice(0, MAX_PREVIEW_ROWS).map((item) => headers.map((h) => String(item?.[h] ?? '')));
          return {
            kind: 'table',
            fileId: record.id,
            fileName: record.originalFilename,
            mimeType: record.mimeType,
            sizeBytes: record.sizeBytes,
            sheetNames: [],
            activeSheet: null,
            headers,
            rows,
            totalRows: arr.length
          };
        }
      } catch {
        // Fallback to raw text preview
      }
      return {
        kind: 'text',
        fileId: record.id,
        fileName: record.originalFilename,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        text: raw.slice(0, 50000)
      };
    }

    if (ext === '.txt') {
      return {
        kind: 'text',
        fileId: record.id,
        fileName: record.originalFilename,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        text: buffer.toString('utf8').slice(0, 50000)
      };
    }

    if (ext === '.pdf') {
      let text = '';
      let numPages = 0;
      try {
        const pdfParseMod = await import('pdf-parse/lib/pdf-parse.js');
        const pdfParse = pdfParseMod.default || pdfParseMod;
        const parsed = await pdfParse(buffer);
        text = String(parsed?.text || '').trim().slice(0, 50000);
        numPages = Number(parsed?.numpages || 0);
      } catch {
        text = '';
      }
      return {
        kind: 'pdf',
        fileId: record.id,
        fileName: record.originalFilename,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        numPages,
        text
      };
    }

    return {
      kind: 'binary',
      fileId: record.id,
      fileName: record.originalFilename,
      mimeType: record.mimeType,
      sizeBytes: record.sizeBytes
    };
  }

  /**
   * Soft-deletes a file record, rolls back its normalized analytics records,
   * and removes its object from MinIO.
   */
  static async deleteFile(ctx, fileId) {
    const record = await this.getFileById(ctx, fileId);

    const removedRecords = await getPrismaClient().$executeRaw`
      DELETE FROM "public"."ingested_records"
      WHERE "file_record_id" = ${fileId}::uuid
        AND "workspace_id" = ${ctx.workspaceId}::uuid
    `;

    await runInTenantContext(ctx, (tx) =>
      tx.fileRecord.updateMany({
        where: { id: fileId, deletedAt: null },
        data: { deletedAt: new Date(), status: 'PURGED' }
      })
    );

    await deleteObject({ bucket: record.bucket, key: record.storageKey }).catch(() => {});
    return { id: fileId, deleted: true, removedRecords: Number(removedRecords || 0) };
  }

  /**
   * Queues an ingestion job for an existing stored file.
   */
  static async queueIngestion(ctx, fileId, { domain, metadata = {} }) {
    const record = await this.getFileById(ctx, fileId);
    const rawJobSecret = crypto.randomBytes(32).toString('hex');
    const jobSecretHash = crypto.createHash('sha256').update(rawJobSecret).digest('hex');

    const importJob = await runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        INSERT INTO "public"."import_jobs" (
          "id",
          "workspace_id",
          "file_record_id",
          "domain",
          "status",
          "metadata",
          "job_secret_hash",
          "job_secret_expires_at",
          "updated_at"
        )
        VALUES (
          gen_random_uuid(),
          ${ctx.workspaceId}::uuid,
          ${record.id}::uuid,
          ${domain}::"import_domain",
          'QUEUED'::"import_status",
          ${JSON.stringify(metadata)}::jsonb,
          ${jobSecretHash},
          CURRENT_TIMESTAMP + interval '24 hours',
          CURRENT_TIMESTAMP
        )
        RETURNING
          "id",
          "workspace_id" AS "workspaceId",
          "file_record_id" AS "fileRecordId",
          "domain"::text AS "domain",
          "status"::text AS "status",
          "created_at" AS "createdAt"
      `;
      return rows[0];
    });

    await enqueueIngestionJob({
      jobId: importJob.id,
      workspaceId: ctx.workspaceId,
      fileRecordId: record.id,
      domain: importJob.domain,
      jobSecret: rawJobSecret
    });

    return importJob;
  }

  /**
   * Lists import jobs in the pinned workspace (enforced by RLS).
   */
  static async listImportJobs(ctx) {
    return runInTenantContext(ctx, (tx) =>
      tx.$queryRaw`
        SELECT
          ij."id",
          ij."workspace_id" AS "workspaceId",
          ij."file_record_id" AS "fileRecordId",
          ij."domain"::text AS "domain",
          ij."status"::text AS "status",
          ij."total_rows" AS "totalRows",
          ij."processed_rows" AS "processedRows",
          ij."successful_rows" AS "successfulRows",
          ij."failed_rows" AS "failedRows",
          ij."error_message" AS "errorMessage",
          ij."created_at" AS "createdAt",
          ij."updated_at" AS "updatedAt"
        FROM "public"."import_jobs" ij
        INNER JOIN "public"."file_records" fr
          ON fr."id" = ij."file_record_id"
        WHERE fr."deleted_at" IS NULL
        ORDER BY ij."created_at" DESC
      `
    );
  }
}
