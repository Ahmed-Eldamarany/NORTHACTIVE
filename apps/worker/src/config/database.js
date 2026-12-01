import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

let poolInstance = null;

/**
 * Returns a singleton pg.Pool connected as northactive_worker.
 * @returns {pg.Pool}
 */
export function getWorkerPool() {
  if (!poolInstance) {
    poolInstance = new Pool({
      connectionString: env.WORKER_DATABASE_URL,
      max: 10
    });
  }
  return poolInstance;
}

/**
 * Claims a queued import job atomically via SECURITY DEFINER claim_worker_job().
 */
export async function claimWorkerJob(jobId, jobSecretHash, leaseSeconds = 300) {
  const pool = getWorkerPool();
  const res = await pool.query(
    `SELECT * FROM "public".claim_worker_job($1::uuid, $2::varchar, $3::integer)`,
    [jobId, jobSecretHash, leaseSeconds]
  );
  return res.rows[0];
}

/**
 * Executes a callback inside a transaction with app.worker_job_id and
 * app.worker_claim_token set so effective_worker_workspace_id() resolves
 * and RLS policies allow access strictly to the claimed workspace.
 */
export async function runInWorkerContext({ jobId, claimToken }, fn) {
  const pool = getWorkerPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('app.worker_job_id', $1, true), set_config('app.worker_claim_token', $2, true)`,
      [jobId, claimToken]
    );
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Marks a claimed import job as COMPLETED via SECURITY DEFINER complete_worker_job().
 */
export async function completeWorkerJob(jobId, claimToken) {
  const pool = getWorkerPool();
  await pool.query(`SELECT "public".complete_worker_job($1::uuid, $2::uuid)`, [jobId, claimToken]);
}

/**
 * Marks a claimed import job as FAILED via SECURITY DEFINER fail_worker_job().
 */
export async function failWorkerJob(jobId, claimToken, errorMessage) {
  const pool = getWorkerPool();
  await pool.query(`SELECT "public".fail_worker_job($1::uuid, $2::uuid, $3::text)`, [
    jobId,
    claimToken,
    String(errorMessage || 'Unknown worker error').slice(0, 2000)
  ]);
}

export async function closeWorkerPool() {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}
