import { Router } from 'express';
import { requirePinnedWorkspace, requireTenantContext } from '../../middlewares/tenant-context.js';
import { validate } from '../../middlewares/validate.js';
import { BillingController } from './billing.controller.js';
import { checkoutSchema } from './billing.validation.js';

export const billingRouter = Router();

billingRouter.get('/plans', BillingController.listPlans);

billingRouter.use(requireTenantContext, requirePinnedWorkspace);

billingRouter.get('/subscription', BillingController.getSubscription);
billingRouter.post('/checkout', validate({ body: checkoutSchema }), BillingController.checkout);
