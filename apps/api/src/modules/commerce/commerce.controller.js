import { HTTP_STATUS } from '@northactive/shared';
import { CommerceService } from './commerce.service.js';

export class CommerceController {
  static async listProducts(req, res, next) {
    try {
      const products = await CommerceService.listProducts(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: products });
    } catch (err) {
      return next(err);
    }
  }

  static async createProduct(req, res, next) {
    try {
      const product = await CommerceService.createProduct(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.CREATED).json({ status: 'ok', data: product });
    } catch (err) {
      return next(err);
    }
  }

  static async listInventory(req, res, next) {
    try {
      const inventory = await CommerceService.listInventory(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: inventory });
    } catch (err) {
      return next(err);
    }
  }

  static async upsertInventory(req, res, next) {
    try {
      const record = await CommerceService.upsertInventory(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: record });
    } catch (err) {
      return next(err);
    }
  }

  static async listSales(req, res, next) {
    try {
      const sales = await CommerceService.listSales(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: sales });
    } catch (err) {
      return next(err);
    }
  }

  static async createSale(req, res, next) {
    try {
      const sale = await CommerceService.createSale(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.CREATED).json({ status: 'ok', data: sale });
    } catch (err) {
      return next(err);
    }
  }

  static async listTransfers(req, res, next) {
    try {
      const transfers = await CommerceService.listTransfers(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: transfers });
    } catch (err) {
      return next(err);
    }
  }

  static async createTransfer(req, res, next) {
    try {
      const transfer = await CommerceService.createTransfer(req.tenantContext, req.body);
      return res.status(HTTP_STATUS.CREATED).json({ status: 'ok', data: transfer });
    } catch (err) {
      return next(err);
    }
  }

  static async completeTransfer(req, res, next) {
    try {
      const transfer = await CommerceService.completeTransfer(req.tenantContext, req.params.transferId);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: transfer });
    } catch (err) {
      return next(err);
    }
  }
}
