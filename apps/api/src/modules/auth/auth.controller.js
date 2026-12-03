import { HTTP_STATUS } from '@northactive/shared';
import { AuthService } from './auth.service.js';

export class AuthController {
  static async register(req, res, next) {
    try {
      const result = await AuthService.register({
        firstName: req.body.firstName,
        lastName: req.body.lastName,
        email: req.body.email,
        password: req.body.password,
        organizationName: req.body.organizationName,
        workspaceName: req.body.workspaceName,
        ipAddress: req.ip || null,
        userAgent: req.get('user-agent') || null
      });
      return res.status(HTTP_STATUS.CREATED).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async login(req, res, next) {
    try {
      const result = await AuthService.login({
        email: req.body.email,
        password: req.body.password,
        ipAddress: req.ip || null,
        userAgent: req.get('user-agent') || null
      });
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async me(req, res, next) {
    try {
      const result = await AuthService.getMe(req);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async refresh(req, res, next) {
    try {
      const result = await AuthService.refresh(req);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async logout(req, res, next) {
    try {
      const result = await AuthService.logout(req);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }
}
