import { HTTP_STATUS } from '@northactive/shared';
import { AiService } from './ai.service.js';

export class AiController {
  static async getContext(req, res, next) {
    try {
      const result = await AiService.getWorkspaceContext(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async updateProfile(req, res, next) {
    try {
      const result = await AiService.updateBusinessProfile(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async clearHistory(req, res, next) {
    try {
      const result = await AiService.clearChatHistory(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async query(req, res, next) {
    try {
      const result = await AiService.queryWorkspace(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }
}
