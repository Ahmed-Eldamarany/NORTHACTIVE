import { APP_NAME, APP_VERSION } from '@northactive/shared';
import { checkDatabaseConnection } from '../../config/database.js';
import { env } from '../../config/env.js';

export class HealthService {
  /**
   * Evaluates process liveness
   */
  static getLiveness() {
    return {
      status: 'ok',
      service: APP_NAME,
      version: APP_VERSION,
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      memoryUsageMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024)
    };
  }

  /**
   * Evaluates readiness against dependencies (Database)
   */
  static async getReadiness() {
    const dbCheck = await checkDatabaseConnection(2000);

    const isReady = dbCheck.ok;

    return {
      status: isReady ? 'ok' : 'degraded',
      service: APP_NAME,
      timestamp: new Date().toISOString(),
      components: {
        database: {
          type: 'postgresql',
          status: dbCheck.ok ? 'connected' : 'disconnected',
          ...(dbCheck.ok ? { latencyMs: dbCheck.latencyMs } : { error: dbCheck.message })
        }
      }
    };
  }
}
