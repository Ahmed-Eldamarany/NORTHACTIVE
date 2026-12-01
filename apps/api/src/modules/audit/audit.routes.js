import { Router } from 'express';
import { requireTenantContext } from '../../middlewares/tenant-context.js';
import { validate } from '../../middlewares/validate.js';
import { AuditController } from './audit.controller.js';
import { listAuditLogsQuerySchema } from './audit.validation.js';

export const auditRouter = Router();

auditRouter.use(requireTenantContext);

auditRouter.get('/', validate({ query: listAuditLogsQuerySchema }), AuditController.list);
