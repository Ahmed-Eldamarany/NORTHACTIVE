import { HTTP_STATUS } from '@northactive/shared';
import { WorkspacesService } from './workspaces.service.js';

export class WorkspacesController {
  static async list(req, res, next) {
    try {
      const workspaces = await WorkspacesService.listWorkspaces(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: workspaces });
    } catch (err) {
      return next(err);
    }
  }

  static async getById(req, res, next) {
    try {
      const workspace = await WorkspacesService.getWorkspaceById(
        req.tenantContext,
        req.params.workspaceId
      );
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: workspace });
    } catch (err) {
      return next(err);
    }
  }

  static async create(req, res, next) {
    try {
      const workspace = await WorkspacesService.createWorkspace(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.CREATED).json({ status: 'ok', data: workspace });
    } catch (err) {
      return next(err);
    }
  }

  static async update(req, res, next) {
    try {
      const workspace = await WorkspacesService.updateWorkspace(
        req.tenantContext,
        req.params.workspaceId,
        req.body
      );
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: workspace });
    } catch (err) {
      return next(err);
    }
  }

  static async remove(req, res, next) {
    try {
      const result = await WorkspacesService.deleteWorkspace(
        req.tenantContext,
        req.params.workspaceId
      );
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async listMembers(req, res, next) {
    try {
      const members = await WorkspacesService.listWorkspaceMembers(
        req.tenantContext,
        req.params.workspaceId
      );
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: members });
    } catch (err) {
      return next(err);
    }
  }

  static async addMember(req, res, next) {
    try {
      const member = await WorkspacesService.addWorkspaceMember(
        req.tenantContext,
        req.params.workspaceId,
        req.body.memberId
      );
      return res.status(HTTP_STATUS.CREATED).json({ status: 'ok', data: member });
    } catch (err) {
      return next(err);
    }
  }

  static async removeMember(req, res, next) {
    try {
      const result = await WorkspacesService.removeWorkspaceMember(
        req.tenantContext,
        req.params.workspaceId,
        req.params.memberId
      );
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }
}
