import { Router } from 'express';
import { requirePinnedWorkspace, requireTenantContext } from '../../middlewares/tenant-context.js';
import { validate } from '../../middlewares/validate.js';
import { AiController } from './ai.controller.js';
import { aiProfileSchema, aiQuerySchema } from './ai.validation.js';

export const aiRouter = Router();

aiRouter.use(requireTenantContext, requirePinnedWorkspace);

aiRouter.get('/context', AiController.getContext);
aiRouter.put('/profile', validate({ body: aiProfileSchema }), AiController.updateProfile);
aiRouter.delete('/history', AiController.clearHistory);
aiRouter.post('/query', validate({ body: aiQuerySchema }), AiController.query);
