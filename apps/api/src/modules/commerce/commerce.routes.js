import { Router } from 'express';
import { requirePinnedWorkspace, requireTenantContext } from '../../middlewares/tenant-context.js';
import { validate } from '../../middlewares/validate.js';
import { CommerceController } from './commerce.controller.js';
import {
  createProductSchema,
  createSaleSchema,
  createTransferSchema,
  transferParamsSchema,
  upsertInventorySchema
} from './commerce.validation.js';

export const commerceRouter = Router();

commerceRouter.use(requireTenantContext, requirePinnedWorkspace);

commerceRouter.get('/products', CommerceController.listProducts);
commerceRouter.post('/products', validate({ body: createProductSchema }), CommerceController.createProduct);

commerceRouter.get('/inventory', CommerceController.listInventory);
commerceRouter.post('/inventory', validate({ body: upsertInventorySchema }), CommerceController.upsertInventory);

commerceRouter.get('/sales', CommerceController.listSales);
commerceRouter.post('/sales', validate({ body: createSaleSchema }), CommerceController.createSale);

commerceRouter.get('/transfers', CommerceController.listTransfers);
commerceRouter.post('/transfers', validate({ body: createTransferSchema }), CommerceController.createTransfer);
commerceRouter.post(
  '/transfers/:transferId/complete',
  validate({ params: transferParamsSchema }),
  CommerceController.completeTransfer
);
