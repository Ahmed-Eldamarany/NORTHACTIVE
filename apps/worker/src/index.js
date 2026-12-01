import { env } from './config/env.js';
import { closeWorkerPool } from './config/database.js';
import { getRedisClient, checkRedisConnection } from './config/redis.js';
import { processIngestionJob } from './processors/ingestion.processor.js';
import { createWorker, QUEUES } from './queues/index.js';

console.log('================================================================');
console.log(' NORTHACTIVE — Background Worker Process');
console.log(` Environment: ${env.NODE_ENV}`);
console.log(` Redis target: ${env.REDIS_HOST}:${env.REDIS_PORT}`);
console.log('================================================================');

let systemWorker = null;
let ingestionWorker = null;
let redisClient = null;

async function bootstrap() {
  console.log('[Worker] Checking Redis connectivity...');
  const redisCheck = await checkRedisConnection(2000);

  if (redisCheck.ok) {
    console.log('[Worker] Redis connectivity confirmed.');
  } else {
    console.warn(
      `[Worker] Redis unavailable (${redisCheck.message}). Worker will retry when connection is established.`
    );
  }

  // Initialize client and foundation worker
  redisClient = getRedisClient();

  // Skeleton worker for system queue (no business jobs registered)
  systemWorker = createWorker(QUEUES.SYSTEM, async (job) => {
    console.log(`[Worker] Processing system job: ${job.name}`);
    return { processedAt: new Date().toISOString() };
  });

  // Data Vault file ingestion worker
  ingestionWorker = createWorker(QUEUES.DATA_INGESTION, processIngestionJob);

  console.log(
    `[Worker] Workers registered for [${QUEUES.SYSTEM}, ${QUEUES.DATA_INGESTION}]. Active and awaiting jobs.`
  );
}

/**
 * Graceful shutdown
 */
async function shutdown(signal) {
  console.log(`\n[Worker] Received ${signal}. Initiating graceful shutdown...`);

  try {
    if (systemWorker) {
      console.log('[Worker] Closing queue workers...');
      await systemWorker.close();
    }
    if (ingestionWorker) {
      await ingestionWorker.close();
      console.log('[Worker] Queue workers closed.');
    }

    await closeWorkerPool();

    if (redisClient) {
      console.log('[Worker] Closing Redis client...');
      await redisClient.quit();
      console.log('[Worker] Redis client closed.');
    }

    console.log('[Worker] Graceful shutdown completed cleanly.');
    process.exit(0);
  } catch (err) {
    console.error('[Worker] Error during shutdown:', err.message);
    process.exit(1);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

bootstrap().catch((err) => {
  console.error('[Worker Fatal Bootstrap Error]', err);
  process.exit(1);
});
