import { Router } from 'express';
import { requireTenantContext } from '../../middlewares/tenant-context.js';
import { validate } from '../../middlewares/validate.js';
import { BranchesController } from './branches.controller.js';
import {
  branchParamsSchema,
  createBranchSchema,
  updateBranchSchema
} from './branches.validation.js';

export const branchesRouter = Router();

branchesRouter.use(requireTenantContext);

branchesRouter.get('/', BranchesController.list);
branchesRouter.post('/', validate({ body: createBranchSchema }), BranchesController.create);
branchesRouter.patch(
  '/:branchId',
  validate({ params: branchParamsSchema, body: updateBranchSchema }),
  BranchesController.update
);
