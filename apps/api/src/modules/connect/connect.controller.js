import { HTTP_STATUS } from '@northactive/shared';
import { ConnectService } from './connect.service.js';

export class ConnectController {
  static async listConnections(req, res, next) {
    try {
      const connections = await ConnectService.listConnections(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: connections });
    } catch (err) {
      return next(err);
    }
  }

  static async createConnection(req, res, next) {
    try {
      const connection = await ConnectService.createConnection(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.CREATED).json({ status: 'ok', data: connection });
    } catch (err) {
      return next(err);
    }
  }

  static async updateConnection(req, res, next) {
    try {
      const connection = await ConnectService.updateConnection(
        req.tenantContext,
        req.params.id,
        req.body
      );
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: connection });
    } catch (err) {
      return next(err);
    }
  }

  static async deleteConnection(req, res, next) {
    try {
      const result = await ConnectService.deleteConnection(req.tenantContext, req.params.id);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async listEvents(req, res, next) {
    try {
      const events = await ConnectService.listEvents(req.tenantContext, req.query);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: events });
    } catch (err) {
      return next(err);
    }
  }

  static async replayEvent(req, res, next) {
    try {
      const event = await ConnectService.replayEvent(req.tenantContext, req.params.id);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: event });
    } catch (err) {
      return next(err);
    }
  }

  static async ingest(req, res, next) {
    try {
      const result = await ConnectService.ingestWebhook(req.params.token, req);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async listAttendance(req, res, next) {
    try {
      const logs = await ConnectService.listAttendance(req.tenantContext, {
        branchId: typeof req.query.branchId === 'string' ? req.query.branchId : undefined,
        limit: req.query.limit ? Number(req.query.limit) : 30
      });
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: logs });
    } catch (err) {
      return next(err);
    }
  }
}
