import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

let prismaInstance = null;

/**
 * Returns a singleton instance of PrismaClient
 * @returns {PrismaClient}
 */
export function getPrismaClient() {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient({
      datasources: {
        db: {
          url: env.DATABASE_URL
        }
      },
      log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']
    });
  }
  return prismaInstance;
}

/**
 * Verifies database connectivity
 * @param {number} [timeoutMs=3000]
 * @returns {Promise<{ ok: boolean, message?: string, latencyMs?: number }>}
 */
export async function checkDatabaseConnection(timeoutMs = 3000) {
  const prisma = getPrismaClient();
  const start = Date.now();

  try {
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Database check timed out after ${timeoutMs}ms`)), timeoutMs)
    );

    await Promise.race([prisma.$queryRaw`SELECT 1`, timeoutPromise]);
    const latencyMs = Date.now() - start;

    return { ok: true, latencyMs };
  } catch (err) {
    return { ok: false, message: err.message };
  }
}

export const prisma = getPrismaClient();
