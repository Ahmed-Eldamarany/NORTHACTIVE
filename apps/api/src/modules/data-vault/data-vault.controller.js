import { HTTP_STATUS } from '@northactive/shared';
import { DataVaultService } from './data-vault.service.js';
import { IMPORT_DOMAINS } from './data-vault.validation.js';

export class DataVaultController {
  static async upload(req, res, next) {
    try {
      const domainRaw = typeof req.body?.domain === 'string' ? req.body.domain.trim().toUpperCase() : null;
      const domain = domainRaw && IMPORT_DOMAINS.includes(domainRaw) ? domainRaw : null;

      const result = await DataVaultService.uploadFile(req.tenantContext, req.file, { domain });
      return res.status(HTTP_STATUS.CREATED).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async list(req, res, next) {
    try {
      const files = await DataVaultService.listFiles(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: files });
    } catch (err) {
      return next(err);
    }
  }

  static async getById(req, res, next) {
    try {
      const file = await DataVaultService.getFileById(req.tenantContext, req.params.fileId);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: file });
    } catch (err) {
      return next(err);
    }
  }

  static async download(req, res, next) {
    try {
      const { record, stream } = await DataVaultService.downloadFile(
        req.tenantContext,
        req.params.fileId
      );
      res.setHeader('Content-Type', record.mimeType || 'application/octet-stream');
      const encodedName = encodeURIComponent(record.originalFilename || 'download');
      const dispositionType = req.query.inline === '1' ? 'inline' : 'attachment';
      res.setHeader(
        'Content-Disposition',
        `${dispositionType}; filename="${encodedName}"; filename*=UTF-8''${encodedName}`
      );
      if (typeof stream?.pipe === 'function') {
        stream.pipe(res);
        return;
      }
      const bytes = await stream.transformToByteArray();
      return res.status(HTTP_STATUS.OK).send(Buffer.from(bytes));
    } catch (err) {
      return next(err);
    }
  }

  static async preview(req, res, next) {
    try {
      const sheet = typeof req.query.sheet === 'string' ? req.query.sheet : undefined;
      const preview = await DataVaultService.previewFile(req.tenantContext, req.params.fileId, { sheet });
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: preview });
    } catch (err) {
      return next(err);
    }
  }

  static async remove(req, res, next) {
    try {
      const result = await DataVaultService.deleteFile(req.tenantContext, req.params.fileId);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: result });
    } catch (err) {
      return next(err);
    }
  }

  static async ingest(req, res, next) {
    try {
      const job = await DataVaultService.queueIngestion(
        req.tenantContext,
        req.params.fileId,
        req.body
      );
      return res.status(HTTP_STATUS.CREATED).json({ status: 'ok', data: job });
    } catch (err) {
      return next(err);
    }
  }

  static async listImports(req, res, next) {
    try {
      const jobs = await DataVaultService.listImportJobs(req.tenantContext);
      return res.status(HTTP_STATUS.OK).json({ status: 'ok', data: jobs });
    } catch (err) {
      return next(err);
    }
  }
}
