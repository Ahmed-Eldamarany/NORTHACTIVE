import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { env } from './env.js';

export const DATA_INGESTION_QUEUE = 'data-ingestion-queue';

let redisConnection = null;
let ingestionQueue = null;

function getRedisConnection() {
  if (!redisConnection) {
    redisConnection = new IORedis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false
    });
  }
  return redisConnection;
}

/**
 * Returns the singleton BullMQ Queue for data ingestion jobs.
 * @returns {Queue}
 */
export function getIngestionQueue() {
  if (!ingestionQueue) {
    ingestionQueue = new Queue(DATA_INGESTION_QUEUE, {
      connection: getRedisConnection()
    });
  }
  return ingestionQueue;
}

/**
 * Enqueues a Data Vault file ingestion job onto BullMQ.
 * @param {object} payload
 * @param {string} payload.jobId
 * @param {string} payload.workspaceId
 * @param {string} payload.fileRecordId
 * @param {string} payload.domain
 * @param {string} payload.jobSecret
 */
export async function enqueueIngestionJob(payload) {
  const queue = getIngestionQueue();
  return queue.add('ingest-file', payload, {
    jobId: payload.jobId,
    removeOnComplete: 100,
    removeOnFail: 200
  });
}

/**
 * Closes queue and Redis connections cleanly (for tests / graceful shutdown).
 */
export async function closeQueues() {
  if (ingestionQueue) {
    await ingestionQueue.close();
    ingestionQueue = null;
  }
  if (redisConnection) {
    await redisConnection.quit();
    redisConnection = null;
  }
}
