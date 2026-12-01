import crypto from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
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

describe('Worker: CSV Parser & End-to-End File Ingestion', () => {
  let superPool;
  let orgId, wsId, fileId, jobId;
  let storageKey;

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
    fileId = crypto.randomUUID();
    jobId = crypto.randomUUID();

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
      if (storageKey) {
        await getWorkerStorageClient()
          .send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: storageKey }))
          .catch(() => {});
      }
      if (wsId) {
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

  it('claims job, downloads from MinIO, parses rows, records row errors, and completes job', async () => {
    const csvContent = 'sku,qty,total\nSKU-1,10,200\nSKU-2,5,100\nSKU-BAD,not_a_num,50\n';
    const checksum = sha256Hex(csvContent);
    storageKey = `workspaces/${wsId}/files/${fileId}/sales.csv`;

    await getWorkerStorageClient().send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: storageKey,
        Body: Buffer.from(csvContent, 'utf8'),
        ContentType: 'text/csv'
      })
    );

    await superPool.query(
      `INSERT INTO "public"."file_records"
        (id, workspace_id, original_filename, storage_key, bucket, mime_type, size_bytes, checksum_sha256, status, updated_at)
       VALUES ($1, $2, 'sales.csv', $3, $4, 'text/csv', $5, $6, 'STORED', CURRENT_TIMESTAMP)`,
      [fileId, wsId, storageKey, env.S3_BUCKET, Buffer.byteLength(csvContent), checksum]
    );

    const jobSecret = crypto.randomBytes(32).toString('hex');
    await superPool.query(
      `INSERT INTO "public"."import_jobs"
        (id, workspace_id, file_record_id, domain, status, job_secret_hash, job_secret_expires_at, updated_at)
       VALUES ($1, $2, $3, 'SALES', 'QUEUED', $4, CURRENT_TIMESTAMP + interval '1 hour', CURRENT_TIMESTAMP)`,
      [jobId, wsId, fileId, sha256Hex(jobSecret)]
    );

    const summary = await processIngestionJob({
      data: { jobId, workspaceId: wsId, fileRecordId: fileId, domain: 'SALES', jobSecret }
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
});
