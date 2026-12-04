import { HTTP_STATUS } from '@northactive/shared';
import { BillingService } from './billing.service.js';

export class BillingController {
  static async listPlans(_req, res, next) {
    try {
      const plans = await BillingService.listPlans();
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: plans });
    } catch (err) {
      return next(err);
    }
  }

  static async getSubscription(req, res, next) {
    try {
      const data = await BillingService.getWorkspaceBilling(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data });
    } catch (err) {
      return next(err);
    }
  }

  static async checkout(req, res, next) {
    try {
      const data = await BillingService.checkout(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data });
    } catch (err) {
      return next(err);
    }
  }
}
