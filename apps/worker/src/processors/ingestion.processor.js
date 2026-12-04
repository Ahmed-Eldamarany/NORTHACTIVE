import crypto from 'node:crypto';
import path from 'node:path';
import {
  claimWorkerJob,
  completeWorkerJob,
  failWorkerJob,
  runInWorkerContext
} from '../config/database.js';
import { getObjectBuffer } from '../config/storage.js';
import { findFieldValue, parseCsv, parseFlexibleNumber, validateDomainRow } from './csv-parser.js';
import { parseExcel } from './excel-parser.js';
import { parsePdf } from './pdf-parser.js';

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function normalizeDateString(rawDate) {
  if (typeof rawDate !== 'string') return null;
  const trimmed = rawDate.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const slashMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (slashMatch) {
    const [, first, second, year] = slashMatch;
    const p1 = Number(first);
    const p2 = Number(second);
    const day = p1 > 12 ? p1 : p2 > 12 ? p2 : p1;
    const month = p1 > 12 ? p2 : p2 > 12 ? p1 : p2;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

function extractNormalizedMetrics(rowData) {
  const rawDate = findFieldValue(rowData, [
    'date',
    'order_date',
    'transaction_date',
    'created_at',
    'تاريخ',
    'التاريخ',
    'تاريخ_الطلب'
  ]);
  const recordDate = normalizeDateString(rawDate !== undefined ? String(rawDate) : null);

  const categoryRaw = findFieldValue(rowData, [
    'category',
    'sku',
    'product',
    'product_name',
    'item',
    'item_name',
    'branch',
    'name',
    'التصنيف',
    'الفئة',
    'المنتج',
    'اسم_المنتج',
    'الصنف',
    'الفرع'
  ]);
  const category =
    categoryRaw !== undefined && categoryRaw !== null && categoryRaw !== ''
      ? String(categoryRaw).slice(0, 255)
      : null;

  const metricQuantity = parseFlexibleNumber(
    findFieldValue(rowData, ['qty', 'quantity', 'units', 'count', 'stock', 'الكمية', 'العدد', 'المخزون'])
  );
  const metricAmount = parseFlexibleNumber(
    findFieldValue(rowData, [
      'total',
      'total_amount',
      'amount',
      'revenue',
      'sales',
      'price',
      'unit_price',
      'الإجمالي',
      'المبلغ',
      'السعر',
      'المبيعات'
    ])
  );

  return { recordDate, category, metricQuantity, metricAmount };
}

async function insertNormalizedRecord(client, { workspaceId, jobId, fileRecordId, domain, rowIndex, rowData }) {
  const { recordDate, category, metricQuantity, metricAmount } = extractNormalizedMetrics(rowData);
  await client.query(
    `INSERT INTO "public"."ingested_records"
      (workspace_id, import_job_id, file_record_id, domain, row_index, record_date, category, metric_quantity, metric_amount, payload)
     VALUES
      ($1::uuid, $2::uuid, $3::uuid, $4::"import_domain", $5::integer, COALESCE($6::date, CURRENT_DATE), $7::varchar, $8::numeric, $9::numeric, $10::jsonb)`,
    [
      workspaceId,
      jobId,
      fileRecordId,
      domain,
      rowIndex,
      recordDate,
      category,
      metricQuantity,
      metricAmount,
      JSON.stringify(rowData)
    ]
  );
}

async function persistParsedRows(client, { workspaceId, jobId, fileRecordId, domain, rows }) {
  let successfulRows = 0;
  let failedRows = 0;

  for (const row of rows) {
    const rowData = row.data || {};
    const check = validateDomainRow(domain, rowData);
    if (check.valid) {
      successfulRows++;
      await insertNormalizedRecord(client, {
        workspaceId,
        jobId,
        fileRecordId,
        domain,
        rowIndex: row.rowNumber,
        rowData
      });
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
          JSON.stringify(rowData).slice(0, 1000),
          check.error,
          workspaceId
        ]
      );
    }
  }

  return { totalRows: rows.length, successfulRows, failedRows };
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
        ({ totalRows, successfulRows, failedRows } = await persistParsedRows(client, {
          workspaceId,
          jobId,
          fileRecordId,
          domain,
          rows: parsed.rows
        }));
      } else if (ext === '.xlsx' || ext === '.xls') {
        const parsed = parseExcel(buffer);
        headers = parsed.headers;
        ({ totalRows, successfulRows, failedRows } = await persistParsedRows(client, {
          workspaceId,
          jobId,
          fileRecordId,
          domain,
          rows: parsed.rows
        }));
      } else if (ext === '.pdf') {
        const parsed = await parsePdf(buffer);
        headers = parsed.headers;
        ({ totalRows, successfulRows, failedRows } = await persistParsedRows(client, {
          workspaceId,
          jobId,
          fileRecordId,
          domain,
          rows: parsed.rows
        }));
      } else if (ext === '.json') {
        const parsed = JSON.parse(buffer.toString('utf8'));
        const items = Array.isArray(parsed) ? parsed : [parsed];
        const rows = items.map((item, i) => ({ rowNumber: i + 1, data: item || {} }));
        ({ totalRows, successfulRows, failedRows } = await persistParsedRows(client, {
          workspaceId,
          jobId,
          fileRecordId,
          domain,
          rows
        }));
      } else {
        throw new Error(`Unsupported ingestion file extension: ${ext || '(none)'}`);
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
