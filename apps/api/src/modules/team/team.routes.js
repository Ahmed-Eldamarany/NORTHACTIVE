import { Router } from 'express';
import { requireTenantContext } from '../../middlewares/tenant-context.js';
import { validate } from '../../middlewares/validate.js';
import { TeamController } from './team.controller.js';
import {
  addMemberSchema,
  memberParamsSchema,
  updateMemberRoleSchema
} from './team.validation.js';

export const teamRouter = Router();

teamRouter.use(requireTenantContext);

teamRouter.get('/members', TeamController.listMembers);
teamRouter.get('/roles', TeamController.listRoles);
teamRouter.post('/members', validate({ body: addMemberSchema }), TeamController.addMember);
teamRouter.patch(
  '/members/:memberId/role',
  validate({ params: memberParamsSchema, body: updateMemberRoleSchema }),
  TeamController.updateMemberRole
);
teamRouter.delete(
  '/members/:memberId',
  validate({ params: memberParamsSchema }),
  TeamController.removeMember
);
