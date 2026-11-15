import Redis from 'ioredis';
import { env } from './env.js';

/**
 * Standard Redis connection configuration for BullMQ and direct clients
 */
export const redisConfig = {
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  password: env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: null, // Required by BullMQ
  enableReadyCheck: false,
  retryStrategy(times) {
    return Math.min(times * 1000, 5000);
  }
};

let sharedClient = null;

/**
 * Returns a shared ioredis client with error handling
 * @returns {Redis}
 */
export function getRedisClient() {
  if (!sharedClient) {
    sharedClient = new Redis(env.REDIS_URL, {
      ...redisConfig,
      lazyConnect: false
    });

    sharedClient.on('connect', () => {
      console.log('[Worker Redis] Connected to Redis server.');
    });

    sharedClient.on('ready', () => {
      console.log('[Worker Redis] Redis client ready.');
    });

    sharedClient.on('error', (err) => {
      // Log connection error cleanly without throwing unhandled event
      if (err.code !== 'ECONNREFUSED') {
        console.error('[Worker Redis Error]', err.message);
      }
    });

    sharedClient.on('close', () => {
      // Connection closed
    });
  }

  return sharedClient;
}

/**
 * Verifies Redis connectivity
 * @param {number} [timeoutMs=2000]
 * @returns {Promise<{ ok: boolean, message?: string }>}
 */
export async function checkRedisConnection(timeoutMs = 2000) {
  let probe = null;
  try {
    probe = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      connectTimeout: timeoutMs,
      lazyConnect: true,
      retryStrategy: () => null // Do not retry for probe check
    });

    probe.on('error', () => {}); // Catch probe connection error

    await probe.connect();
    const ping = await probe.ping();
    await probe.quit();

    return { ok: ping === 'PONG' };
  } catch (err) {
    if (probe) {
      try {
        probe.disconnect();
      } catch (_err) {
        // Suppress disconnection cleanup error
      }
    }
    return { ok: false, message: err.message || 'Connection refused' };
  }
}
