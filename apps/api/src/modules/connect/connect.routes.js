import { Router } from 'express';
import { requirePinnedWorkspace, requireTenantContext } from '../../middlewares/tenant-context.js';
import { validate } from '../../middlewares/validate.js';
import { ConnectController } from './connect.controller.js';
import {
  connectionParamsSchema,
  createConnectionSchema,
  eventParamsSchema,
  ingestParamsSchema,
  listEventsQuerySchema,
  updateConnectionSchema
} from './connect.validation.js';

export const connectRouter = Router();

// Public inbound webhook ingestion (authenticated by :token + HMAC-SHA256)
connectRouter.post(
  '/ingest/:token',
  validate({ params: ingestParamsSchema }),
  ConnectController.ingest
);

// Authenticated workspace routes
connectRouter.use(requireTenantContext, requirePinnedWorkspace);

connectRouter.get('/connections', ConnectController.listConnections);
connectRouter.post(
  '/connections',
  validate({ body: createConnectionSchema }),
  ConnectController.createConnection
);
connectRouter.patch(
  '/connections/:id',
  validate({ params: connectionParamsSchema, body: updateConnectionSchema }),
  ConnectController.updateConnection
);
connectRouter.delete(
  '/connections/:id',
  validate({ params: connectionParamsSchema }),
  ConnectController.deleteConnection
);

connectRouter.get(
  '/events',
  validate({ query: listEventsQuerySchema }),
  ConnectController.listEvents
);
connectRouter.get('/attendance', ConnectController.listAttendance);
connectRouter.post(
  '/events/:id/replay',
  validate({ params: eventParamsSchema }),
  ConnectController.replayEvent
);
