import { Router } from 'express';
import { healthRouter } from '../modules/health/health.routes.js';

export const v1Router = Router();

// Mount health routes under /api/v1/health
v1Router.use('/health', healthRouter);

// Root /api/v1 info
v1Router.get('/', (_req, res) => {
  res.json({
    name: 'NORTHACTIVE API',
    version: 'v1',
    status: 'operational',
    docs: '/api/v1/health/live'
  });
});
