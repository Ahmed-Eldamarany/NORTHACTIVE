import { HTTP_STATUS } from '@northactive/shared';
import { AuditService } from './audit.service.js';

export class AuditController {
  static async list(req, res, next) {
    try {
      const logs = await AuditService.listAuditLogs(req.tenantContext, req.query);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: logs });
    } catch (err) {
      return next(err);
    }
  }
}
