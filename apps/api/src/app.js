import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { requestIdMiddleware } from './middlewares/request-id.js';
import { errorHandler } from './middlewares/error-handler.js';
import { notFoundHandler } from './middlewares/not-found.js';
import { healthRouter } from './modules/health/health.routes.js';
import { v1Router } from './routes/v1.js';

export function createApp() {
  const app = express();

  // Security and utilities
  app.use(helmet());
  app.use(cors({ origin: '*' }));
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

  // Versioned API routes
  app.use('/api/v1', v1Router);

  // 404 Handler
  app.use(notFoundHandler);

  // Centralized Error Handler
  app.use(errorHandler);

  return app;
}
