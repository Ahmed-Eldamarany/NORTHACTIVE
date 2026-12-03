import { createApp } from './app.js';
import { env } from './config/env.js';
import { getAppPrismaClient, getPrismaClient } from './config/database.js';

const app = createApp();

const server = app.listen(env.PORT, env.HOST, () => {
  console.log(`[NORTHACTIVE API] Server running on http://${env.HOST}:${env.PORT}`);
  console.log(`[NORTHACTIVE API] Environment: ${env.NODE_ENV}`);
  console.log(`[NORTHACTIVE API] Health check live:  http://${env.HOST}:${env.PORT}/health/live`);
  console.log(`[NORTHACTIVE API] Health check ready: http://${env.HOST}:${env.PORT}/health/ready`);
  console.log(`[NORTHACTIVE API] Versioned router:   http://${env.HOST}:${env.PORT}/api/v1`);
});

let isShuttingDown = false;

/**
 * Graceful shutdown handler
 */
async function gracefulShutdown(signal) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  console.log(`\n[NORTHACTIVE API] Received ${signal}. Starting graceful shutdown...`);

  // Force shutdown after timeout
  setTimeout(() => {
    console.error('[NORTHACTIVE API] Graceful shutdown timed out. Forcing process exit.');
    process.exit(1);
  }, 10000).unref();

  server.close(async () => {
    console.log('[NORTHACTIVE API] HTTP server closed.');

    const results = await Promise.allSettled([
      getPrismaClient().$disconnect(),
      getAppPrismaClient().$disconnect()
    ]);

    for (const result of results) {
      if (result.status === 'rejected') {
        console.error('[NORTHACTIVE API] Error closing database connection:', result.reason);
      }
    }

    console.log('[NORTHACTIVE API] Database connections closed.');
    process.exit(0);
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
