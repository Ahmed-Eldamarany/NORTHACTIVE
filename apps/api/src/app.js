import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { createRateLimiter } from './middlewares/rate-limit.js';
import { requestIdMiddleware } from './middlewares/request-id.js';
import { errorHandler } from './middlewares/error-handler.js';
import { notFoundHandler } from './middlewares/not-found.js';
import { healthRouter } from './modules/health/health.routes.js';
import { v1Router } from './routes/v1.js';

function resolveCorsOptions(corsOrigin) {
  const trimmed = (corsOrigin || '*').trim();
  if (trimmed === '*') {
    return { origin: '*' };
  }

  const origins = trimmed
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    return { origin: '*' };
  }

  return { origin: origins.length === 1 ? origins[0] : origins };
}

export function createApp() {
  const app = express();

  // Security and utilities
  app.use(helmet());
  app.use(cors(resolveCorsOptions(env.CORS_ORIGIN)));
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      }
    })
  );
  app.use(express.urlencoded({ extended: true }));
  app.use(requestIdMiddleware);

  // Direct container / infrastructure health probes
  app.use('/health', healthRouter);

  // Rate limiting for versioned API routes (skipping health probes)
  const apiRateLimiter = createRateLimiter({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX,
    skip: (req) => req.path === '/health' || req.path.startsWith('/health/')
  });
  const authRateLimiter = createRateLimiter({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.AUTH_RATE_LIMIT_MAX
  });

  app.use('/api/v1', apiRateLimiter);
  app.use('/api/v1/auth', authRateLimiter);

  // Versioned API routes
  app.use('/api/v1', v1Router);

  // 404 Handler
  app.use(notFoundHandler);

  // Centralized Error Handler
  app.use(errorHandler);

  return app;
}
