import { Router } from 'express';
import { requirePinnedWorkspace, requireTenantContext } from '../../middlewares/tenant-context.js';
import { validate } from '../../middlewares/validate.js';
import { AiController } from './ai.controller.js';
import { aiQuerySchema } from './ai.validation.js';

export const aiRouter = Router();

aiRouter.use(requireTenantContext, requirePinnedWorkspace);

aiRouter.post('/query', validate({ body: aiQuerySchema }), AiController.query);
