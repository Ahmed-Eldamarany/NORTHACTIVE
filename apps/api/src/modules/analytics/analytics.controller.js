import { HTTP_STATUS } from '@northactive/shared';
import { AnalyticsService } from './analytics.service.js';

export class AnalyticsController {
  static async summary(req, res, next) {
    try {
      const data = await AnalyticsService.getSummary(req.tenantContext, req.query);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data });
    } catch (err) {
      return next(err);
    }
  }

  static async records(req, res, next) {
    try {
      const data = await AnalyticsService.getRecords(req.tenantContext, req.query);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data });
    } catch (err) {
      return next(err);
    }
  }

  static async timeseries(req, res, next) {
    try {
      const data = await AnalyticsService.getTimeseries(req.tenantContext, req.query);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data });
    } catch (err) {
      return next(err);
    }
  }

  static async compare(req, res, next) {
    try {
      const data = await AnalyticsService.compareScenarios(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data });
    } catch (err) {
      return next(err);
    }
  }

  static async optimize(req, res, next) {
    try {
      const data = await AnalyticsService.optimizeOperations(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data });
    } catch (err) {
      return next(err);
    }
  }
}
