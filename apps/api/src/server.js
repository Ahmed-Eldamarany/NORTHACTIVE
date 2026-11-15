import { createApp } from './app.js';
import { env } from './config/env.js';
import { getPrismaClient } from './config/database.js';

const app = createApp();

const server = app.listen(env.PORT, env.HOST, () => {
  console.log(`[NORTHACTIVE API] Server running on http://${env.HOST}:${env.PORT}`);
  console.log(`[NORTHACTIVE API] Environment: ${env.NODE_ENV}`);
  console.log(`[NORTHACTIVE API] Health check live:  http://${env.HOST}:${env.PORT}/health/live`);
  console.log(`[NORTHACTIVE API] Health check ready: http://${env.HOST}:${env.PORT}/health/ready`);
  console.log(`[NORTHACTIVE API] Versioned router:   http://${env.HOST}:${env.PORT}/api/v1`);
});

/**
 * Graceful shutdown handler
 */
async function gracefulShutdown(signal) {
  console.log(`\n[NORTHACTIVE API] Received ${signal}. Starting graceful shutdown...`);

  server.close(async () => {
    console.log('[NORTHACTIVE API] HTTP server closed.');

    try {
      const prisma = getPrismaClient();
      await prisma.$disconnect();
      console.log('[NORTHACTIVE API] Database connection closed.');
    } catch (err) {
      console.error('[NORTHACTIVE API] Error closing database connection:', err);
    }

    process.exit(0);
  });

  // Force shutdown after timeout
  setTimeout(() => {
    console.error('[NORTHACTIVE API] Graceful shutdown timed out. Forcing process exit.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
