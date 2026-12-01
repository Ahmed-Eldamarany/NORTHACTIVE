import { HTTP_STATUS } from '@northactive/shared';
import { BranchesService } from './branches.service.js';

export class BranchesController {
  static async list(req, res, next) {
    try {
      const branches = await BranchesService.listBranches(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: branches });
    } catch (err) {
      return next(err);
    }
  }

  static async create(req, res, next) {
    try {
      const branch = await BranchesService.createBranch(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.CREATED).json({ status: 'ok', data: branch });
    } catch (err) {
      return next(err);
    }
  }

  static async update(req, res, next) {
    try {
      const branch = await BranchesService.updateBranch(
        req.tenantContext,
        req.params.branchId,
        req.body
      );
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: branch });
    } catch (err) {
      return next(err);
    }
  }
}
