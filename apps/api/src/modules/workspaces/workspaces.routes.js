import { Router } from 'express';
import { requireTenantContext } from '../../middlewares/tenant-context.js';
import { validate } from '../../middlewares/validate.js';
import { WorkspacesController } from './workspaces.controller.js';
import {
  addWorkspaceMemberSchema,
  createWorkspaceSchema,
  updateWorkspaceSchema,
  workspaceMemberParamsSchema,
  workspaceParamsSchema
} from './workspaces.validation.js';

export const workspacesRouter = Router();

workspacesRouter.use(requireTenantContext);

workspacesRouter.get('/', WorkspacesController.list);

workspacesRouter.post(
  '/',
  validate({ body: createWorkspaceSchema }),
  WorkspacesController.create
);

workspacesRouter.get(
  '/:workspaceId',
  validate({ params: workspaceParamsSchema }),
  WorkspacesController.getById
);

workspacesRouter.patch(
  '/:workspaceId',
  validate({ params: workspaceParamsSchema, body: updateWorkspaceSchema }),
  WorkspacesController.update
);

workspacesRouter.delete(
  '/:workspaceId',
  validate({ params: workspaceParamsSchema }),
  WorkspacesController.remove
);

workspacesRouter.get(
  '/:workspaceId/members',
  validate({ params: workspaceParamsSchema }),
  WorkspacesController.listMembers
);

workspacesRouter.post(
  '/:workspaceId/members',
  validate({ params: workspaceParamsSchema, body: addWorkspaceMemberSchema }),
  WorkspacesController.addMember
);

workspacesRouter.delete(
  '/:workspaceId/members/:memberId',
  validate({ params: workspaceMemberParamsSchema }),
  WorkspacesController.removeMember
);
