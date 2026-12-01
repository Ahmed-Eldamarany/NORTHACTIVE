import { Router } from 'express';
import { requirePinnedWorkspace, requireTenantContext } from '../../middlewares/tenant-context.js';
import { validate } from '../../middlewares/validate.js';
import { AnalyticsController } from './analytics.controller.js';
import {
  analyticsFilterQuerySchema,
  analyticsRecordsQuerySchema
} from './analytics.validation.js';

export const analyticsRouter = Router();

analyticsRouter.use(requireTenantContext, requirePinnedWorkspace);

analyticsRouter.get(
  '/summary',
  validate({ query: analyticsFilterQuerySchema }),
  AnalyticsController.summary
);

analyticsRouter.get(
  '/records',
  validate({ query: analyticsRecordsQuerySchema }),
  AnalyticsController.records
);

analyticsRouter.get(
  '/timeseries',
  validate({ query: analyticsFilterQuerySchema }),
  AnalyticsController.timeseries
);
