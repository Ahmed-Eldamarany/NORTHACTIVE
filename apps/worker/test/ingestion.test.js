import crypto from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import * as XLSX from 'xlsx';
import { CreateBucketCommand, DeleteObjectCommand, HeadBucketCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { closeWorkerPool } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { getWorkerStorageClient } from '../src/config/storage.js';
import { parseCsv, validateDomainRow } from '../src/processors/csv-parser.js';
import { processIngestionJob } from '../src/processors/ingestion.processor.js';

const SUPER_DB_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/northactive_dev';

function sha256Hex(val) {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function createXlsxBuffer(rows) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function buildMinimalPdfBuffer(lines) {
  const escapePdf = (str) => str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const textOps = lines
    .map((line, idx) => (idx === 0 ? `(${escapePdf(line)}) Tj` : `0 -16 Td (${escapePdf(line)}) Tj`))
    .join('\n');
  const streamContent = `BT\n/F1 12 Tf\n72 720 Td\n${textOps}\nET\n`;

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}

describe('Worker: CSV, Excel & PDF End-to-End File Ingestion', () => {
  let superPool;
  let orgId, wsId;
  const storageKeys = [];

  async function enqueueAndProcess({ filename, contentType, buffer, domain = 'SALES' }) {
    const fileId = crypto.randomUUID();
    const jobId = crypto.randomUUID();
    const key = `workspaces/${wsId}/files/${fileId}/${filename}`;
    storageKeys.push(key);

    await getWorkerStorageClient().send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: contentType
      })
    );

    const checksum = sha256Hex(buffer);
    await superPool.query(
      `INSERT INTO "public"."file_records"
        (id, workspace_id, original_filename, storage_key, bucket, mime_type, size_bytes, checksum_sha256, status, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'STORED', CURRENT_TIMESTAMP)`,
      [fileId, wsId, filename, key, env.S3_BUCKET, contentType, buffer.length, checksum]
    );

    const jobSecret = crypto.randomBytes(32).toString('hex');
    await superPool.query(
      `INSERT INTO "public"."import_jobs"
        (id, workspace_id, file_record_id, domain, status, job_secret_hash, job_secret_expires_at, updated_at)
       VALUES ($1, $2, $3, $4, 'QUEUED', $5, CURRENT_TIMESTAMP + interval '1 hour', CURRENT_TIMESTAMP)`,
      [jobId, wsId, fileId, domain, sha256Hex(jobSecret)]
    );

    const summary = await processIngestionJob({
      data: { jobId, workspaceId: wsId, fileRecordId: fileId, domain, jobSecret }
    });

    return { fileId, jobId, summary };
  }

  before(async () => {
    superPool = new pg.Pool({ connectionString: SUPER_DB_URL });

    const s3 = getWorkerStorageClient();
    try {
      await s3.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET }));
    } catch {
      await s3.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET }));
    }

    orgId = crypto.randomUUID();
    wsId = crypto.randomUUID();

    await superPool.query(
      `INSERT INTO "public"."organizations" (id, name, slug, updated_at) VALUES ($1, $2, $3, CURRENT_TIMESTAMP)`,
      [orgId, 'Worker Test Org', `w-org-${Date.now()}`]
    );
    await superPool.query(
      `INSERT INTO "public"."workspaces" (id, organization_id, name, slug, updated_at) VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)`,
      [wsId, orgId, 'Worker Test WS', 'w-ws']
    );
  });

  after(async () => {
    try {
      for (const key of storageKeys) {
        await getWorkerStorageClient()
          .send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }))
          .catch(() => {});
      }
      if (wsId) {
        await superPool.query(`DELETE FROM "public"."ingested_records" WHERE workspace_id = $1`, [wsId]);
        await superPool.query(`DELETE FROM "public"."import_job_row_errors" WHERE workspace_id = $1`, [wsId]);
        await superPool.query(`DELETE FROM "public"."import_jobs" WHERE workspace_id = $1`, [wsId]);
        await superPool.query(`DELETE FROM "public"."file_records" WHERE workspace_id = $1`, [wsId]);
      }
      if (orgId) {
        await superPool.query(`DELETE FROM "public"."workspaces" WHERE organization_id = $1`, [orgId]);
        await superPool.query(`DELETE FROM "public"."organizations" WHERE id = $1`, [orgId]);
      }
    } finally {
      await closeWorkerPool();
      await superPool?.end();
    }
  });

  it('parses RFC-4180 CSV and validates domain rows', () => {
    const csv = 'sku,qty,total\n"SKU, 1",5,100.50\nSKU-2,bad,50\n';
    const parsed = parseCsv(csv);
    assert.deepEqual(parsed.headers, ['sku', 'qty', 'total']);
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0].data.sku, 'SKU, 1');
    assert.equal(validateDomainRow('SALES', parsed.rows[0].data).valid, true);
    assert.equal(validateDomainRow('SALES', parsed.rows[1].data).valid, false);
  });

  it('claims job, downloads CSV from MinIO, parses rows, records row errors, and completes job', async () => {
    const csvBuffer = Buffer.from('sku,qty,total\nSKU-1,10,200\nSKU-2,5,100\nSKU-BAD,not_a_num,50\n', 'utf8');
    const { jobId, summary } = await enqueueAndProcess({
      filename: 'sales.csv',
      contentType: 'text/csv',
      buffer: csvBuffer
    });

    assert.equal(summary.totalRows, 3);
    assert.equal(summary.processedRows, 3);
    assert.equal(summary.successfulRows, 2);
    assert.equal(summary.failedRows, 1);
    assert.equal(summary.reconciliationHash.length, 64);

    const jobRes = await superPool.query(
      `SELECT status::text, total_rows, processed_rows, successful_rows, failed_rows, reconciliation_hash
       FROM "public"."import_jobs" WHERE id = $1`,
      [jobId]
    );
    const jobRow = jobRes.rows[0];
    assert.equal(jobRow.status, 'COMPLETED');
    assert.equal(jobRow.total_rows, 3);
    assert.equal(jobRow.successful_rows, 2);
    assert.equal(jobRow.failed_rows, 1);

    const errRes = await superPool.query(
      `SELECT row_index, column_name, error_code FROM "public"."import_job_row_errors" WHERE import_job_id = $1`,
      [jobId]
    );
    assert.equal(errRes.rowCount, 1);
    assert.equal(errRes.rows[0].row_index, 4);
    assert.equal(errRes.rows[0].column_name, 'qty');
  });

  it('ingests .xlsx files via MinIO and PostgreSQL, persisting valid rows and recording row errors', async () => {
    const xlsxBuffer = createXlsxBuffer([
      ['Date', 'Category', 'Qty', 'Total'],
      ['2026-03-01', 'Electronics', 4, 499.99],
      ['2026-03-02', 'Apparel', 'invalid_qty', 120.0],
      ['2026-03-03', 'Home', 2, 85.5]
    ]);

    const { jobId, summary } = await enqueueAndProcess({
      filename: 'sales.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: xlsxBuffer
    });

    assert.equal(summary.totalRows, 3);
    assert.equal(summary.processedRows, 3);
    assert.equal(summary.successfulRows, 2);
    assert.equal(summary.failedRows, 1);

    const recRes = await superPool.query(
      `SELECT row_index, category, metric_quantity::float8 AS qty, metric_amount::float8 AS amount
       FROM "public"."ingested_records"
       WHERE import_job_id = $1
       ORDER BY row_index`,
      [jobId]
    );
    assert.equal(recRes.rowCount, 2);
    assert.equal(recRes.rows[0].category, 'Electronics');
    assert.equal(recRes.rows[0].qty, 4);
    assert.equal(recRes.rows[0].amount, 499.99);
    assert.equal(recRes.rows[1].category, 'Home');

    const errRes = await superPool.query(
      `SELECT row_index, column_name, error_code FROM "public"."import_job_row_errors" WHERE import_job_id = $1`,
      [jobId]
    );
    assert.equal(errRes.rowCount, 1);
    assert.equal(errRes.rows[0].row_index, 3);
    assert.equal(errRes.rows[0].column_name, 'qty');
    assert.equal(errRes.rows[0].error_code, 'ROW_VALIDATION_ERROR');
  });

  it('ingests .pdf files via MinIO and PostgreSQL, persisting valid rows and recording row errors', async () => {
    const pdfBuffer = buildMinimalPdfBuffer([
      'Date | Category | Qty | Total',
      '2026-04-01 | Footwear | 6 | 300.00',
      '2026-04-02 | Accessories | bad_qty | 45.00'
    ]);

    const { jobId, summary } = await enqueueAndProcess({
      filename: 'sales.pdf',
      contentType: 'application/pdf',
      buffer: pdfBuffer
    });

    assert.equal(summary.totalRows, 2);
    assert.equal(summary.processedRows, 2);
    assert.equal(summary.successfulRows, 1);
    assert.equal(summary.failedRows, 1);

    const recRes = await superPool.query(
      `SELECT row_index, category, metric_quantity::float8 AS qty, metric_amount::float8 AS amount
       FROM "public"."ingested_records"
       WHERE import_job_id = $1`,
      [jobId]
    );
    assert.equal(recRes.rowCount, 1);
    assert.equal(recRes.rows[0].category, 'Footwear');
    assert.equal(recRes.rows[0].qty, 6);
    assert.equal(recRes.rows[0].amount, 300);

    const errRes = await superPool.query(
      `SELECT row_index, column_name, error_code FROM "public"."import_job_row_errors" WHERE import_job_id = $1`,
      [jobId]
    );
    assert.equal(errRes.rowCount, 1);
    assert.equal(errRes.rows[0].row_index, 3);
    assert.equal(errRes.rows[0].column_name, 'qty');
  });
});
