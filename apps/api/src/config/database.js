import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

let prismaInstance = null;
let appPrismaInstance = null;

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
 * Returns a singleton PrismaClient connected as northactive_app (NOBYPASSRLS)
 * for tenant-scoped requests enforced by PostgreSQL Row-Level Security.
 * @returns {PrismaClient}
 */
export function getAppPrismaClient() {
  if (!appPrismaInstance) {
    appPrismaInstance = new PrismaClient({
      datasources: {
        db: {
          url: env.APP_DATABASE_URL
        }
      },
      log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']
    });
  }
  return appPrismaInstance;
}

/**
 * Executes a callback inside a PostgreSQL transaction with transaction-local
 * session and tenant context GUCs set on the northactive_app connection.
 *
 * @template T
 * @param {object} context
 * @param {string} context.sessionTokenHash
 * @param {string} context.orgId
 * @param {string | null} [context.workspaceId]
 * @param {(tx: import('@prisma/client').Prisma.TransactionClient) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function runInTenantContext({ sessionTokenHash, orgId, workspaceId = null }, fn) {
  const appPrisma = getAppPrismaClient();
  return appPrisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`
        SELECT
          set_config('app.session_credential', ${sessionTokenHash}, true),
          set_config('app.requested_org_id', ${orgId}, true),
          set_config('app.requested_workspace_id', ${workspaceId ?? ''}, true)
      `;
      return fn(tx);
    },
    { maxWait: 10000, timeout: 15000 }
  );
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
