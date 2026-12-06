import { HTTP_STATUS } from '@northactive/shared';
import { TeamService } from './team.service.js';

export class TeamController {
  static async listMembers(req, res, next) {
    try {
      const members = await TeamService.listMembers(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: members });
    } catch (err) {
      return next(err);
    }
  }

  static async listRoles(req, res, next) {
    try {
      const roles = await TeamService.listRoles(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: roles });
    } catch (err) {
      return next(err);
    }
  }

  static async listPermissions(req, res, next) {
    try {
      const permissions = await TeamService.listPermissions(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: permissions });
    } catch (err) {
      return next(err);
    }
  }

  static async addMember(req, res, next) {
    try {
      const member = await TeamService.addMember(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.CREATED).json({ status: 'ok', data: member });
    } catch (err) {
      return next(err);
    }
  }

  static async updateMemberRole(req, res, next) {
    try {
      const member = await TeamService.updateMemberRole(
        req.tenantContext,
        req.params.memberId,
        req.body
      );
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: member });
    } catch (err) {
      return next(err);
    }
  }

  static async updateMemberPermissions(req, res, next) {
    try {
      const result = await TeamService.updateMemberPermissions(
        req.tenantContext,
        req.params.memberId,
        req.body
      );
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async removeMember(req, res, next) {
    try {
      const result = await TeamService.removeMember(req.tenantContext, req.params.memberId);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }
}
