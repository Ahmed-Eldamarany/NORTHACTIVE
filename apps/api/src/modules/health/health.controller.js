import { HTTP_STATUS } from '@northactive/shared';
import { HealthService } from './health.service.js';

export class HealthController {
  /**
   * GET /health/live
   */
  static getLive(_req, res) {
    const liveness = HealthService.getLiveness();
    return res.status(HTTP_STATUS.OK).json(liveness);
  }

  /**
   * GET /health/ready
   */
  static async getReady(_req, res, next) {
    try {
      const readiness = await HealthService.getReadiness();
      const statusCode = readiness.status === 'ok' ? HTTP_STATUS.OK : HTTP_STATUS.SERVICE_UNAVAILABLE;
      return res.status(statusCode).json(readiness);
    } catch (err) {
      next(err);
    }
  }
}
