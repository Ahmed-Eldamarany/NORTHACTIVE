import crypto from 'node:crypto';
import path from 'node:path';
import {
  claimWorkerJob,
  completeWorkerJob,
  failWorkerJob,
  runInWorkerContext
} from '../config/database.js';
import { getObjectBuffer } from '../config/storage.js';
import { parseCsv, validateDomainRow } from './csv-parser.js';

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

/**
 * Processes a Data Vault file ingestion job using PostgreSQL's
 * claim_worker_job / effective_worker_workspace_id() / complete_worker_job
 * security contract.
 *
 * @param {import('bullmq').Job} job
 */
export async function processIngestionJob(job) {
  const { jobId, fileRecordId, domain, jobSecret } = job.data || {};
  if (!jobId || !fileRecordId || !domain || !jobSecret) {
    throw new Error('Malformed ingestion job payload');
  }

  const jobSecretHash = sha256Hex(jobSecret);
  const claimed = await claimWorkerJob(jobId, jobSecretHash, 300);
  const claimToken = claimed.out_claim_token;
  const workspaceId = claimed.out_workspace_id;

  try {
    const summary = await runInWorkerContext({ jobId, claimToken }, async (client) => {
      const fileRes = await client.query(
        `SELECT id, bucket, storage_key, original_filename, mime_type, checksum_sha256
         FROM "public"."file_records"
         WHERE id = $1::uuid AND deleted_at IS NULL`,
        [fileRecordId]
      );

      if (fileRes.rowCount === 0) {
        throw new Error(`File record ${fileRecordId} not found in claimed workspace`);
      }

      const fileRecord = fileRes.rows[0];
      const buffer = await getObjectBuffer(fileRecord.bucket, fileRecord.storage_key);
      const actualChecksum = sha256Hex(buffer);

      if (actualChecksum !== fileRecord.checksum_sha256) {
        throw new Error(
          `Checksum mismatch for ${fileRecord.original_filename}: expected ${fileRecord.checksum_sha256}, got ${actualChecksum}`
        );
      }

      const ext = path.extname(fileRecord.original_filename || '').toLowerCase();
      let totalRows = 0;
      let successfulRows = 0;
      let failedRows = 0;
      let headers = [];

      if (ext === '.csv' || ext === '.txt') {
        const parsed = parseCsv(buffer.toString('utf8'));
        headers = parsed.headers;
        totalRows = parsed.rows.length;

        for (const row of parsed.rows) {
          const check = validateDomainRow(domain, row.data);
          if (check.valid) {
            successfulRows++;
          } else {
            failedRows++;
            await client.query(
              `INSERT INTO "public"."import_job_row_errors"
                (id, import_job_id, row_index, column_name, error_code, raw_value, error_message, workspace_id)
               VALUES
                (gen_random_uuid(), $1::uuid, $2::integer, $3::varchar, 'ROW_VALIDATION_ERROR', $4::text, $5::text, $6::uuid)`,
              [
                jobId,
                row.rowNumber,
                check.field,
                JSON.stringify(row.data).slice(0, 1000),
                check.error,
                workspaceId
              ]
            );
          }
        }
      } else if (ext === '.json') {
        const parsed = JSON.parse(buffer.toString('utf8'));
        const items = Array.isArray(parsed) ? parsed : [parsed];
        totalRows = items.length;
        for (let i = 0; i < items.length; i++) {
          const check = validateDomainRow(domain, items[i] || {});
          if (check.valid) {
            successfulRows++;
          } else {
            failedRows++;
            await client.query(
              `INSERT INTO "public"."import_job_row_errors"
                (id, import_job_id, row_index, column_name, error_code, raw_value, error_message, workspace_id)
               VALUES
                (gen_random_uuid(), $1::uuid, $2::integer, $3::varchar, 'ROW_VALIDATION_ERROR', $4::text, $5::text, $6::uuid)`,
              [
                jobId,
                i + 1,
                check.field,
                JSON.stringify(items[i]).slice(0, 1000),
                check.error,
                workspaceId
              ]
            );
          }
        }
      } else {
        // Binary/document formats (.xlsx, .xls, .pdf) stored & verified
        totalRows = 1;
        successfulRows = 1;
      }

      const processedRows = successfulRows + failedRows;
      const reconciliationHash = sha256Hex(
        `${jobId}:${fileRecord.checksum_sha256}:${totalRows}:${successfulRows}:${failedRows}`
      );

      await client.query(
        `UPDATE "public"."import_jobs"
         SET total_rows = $1::integer,
             processed_rows = $2::integer,
             successful_rows = $3::integer,
             failed_rows = $4::integer,
             reconciliation_hash = $5::varchar,
             metadata = COALESCE(metadata, '{}'::jsonb) || $6::jsonb
         WHERE id = $7::uuid`,
        [
          totalRows,
          processedRows,
          successfulRows,
          failedRows,
          reconciliationHash,
          JSON.stringify({ headers, filename: fileRecord.original_filename, ext }),
          jobId
        ]
      );

      return { totalRows, processedRows, successfulRows, failedRows, reconciliationHash };
    });

    await completeWorkerJob(jobId, claimToken);
    return summary;
  } catch (err) {
    await failWorkerJob(jobId, claimToken, err.message).catch(() => {});
    throw err;
  }
}
