import { Worker } from 'bullmq';
import { redisConfig } from '../config/redis.js';

export const QUEUES = Object.freeze({
  SYSTEM: 'system-queue',
  DATA_INGESTION: 'data-ingestion-queue'
});

/**
 * Creates a BullMQ worker instance
 * @param {string} queueName
 * @param {Function} processor
 * @param {object} [opts]
 * @returns {Worker}
 */
export function createWorker(queueName, processor, opts = {}) {
  const worker = new Worker(queueName, processor, {
    connection: redisConfig,
    concurrency: opts.concurrency || 5,
    ...opts
  });

  worker.on('completed', (job) => {
    console.log(`[Worker Job Completed] Queue: ${queueName}, Job ID: ${job.id}`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[Worker Job Failed] Queue: ${queueName}, Job ID: ${job?.id}, Error: ${err.message}`);
  });

  worker.on('error', (err) => {
    // Only log non-transient retry errors to prevent log flooding
    if (err.code !== 'ECONNREFUSED') {
      console.error(`[Worker Error] Queue: ${queueName}, Error: ${err.message}`);
    }
  });

  return worker;
}
