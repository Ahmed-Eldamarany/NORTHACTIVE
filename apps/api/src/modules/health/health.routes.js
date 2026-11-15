import { Router } from 'express';
import { HealthController } from './health.controller.js';

export const healthRouter = Router();

healthRouter.get('/live', HealthController.getLive);
healthRouter.get('/ready', HealthController.getReady);
