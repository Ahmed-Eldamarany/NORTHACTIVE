import { Router } from 'express';
import multer from 'multer';
import { requirePinnedWorkspace, requireTenantContext } from '../../middlewares/tenant-context.js';
import { validate } from '../../middlewares/validate.js';
import { DataVaultController } from './data-vault.controller.js';
import { fileParamsSchema, ingestFileSchema } from './data-vault.validation.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024 // 25 MB
  }
});

export const dataVaultRouter = Router();

dataVaultRouter.use(requireTenantContext, requirePinnedWorkspace);

dataVaultRouter.get('/files', DataVaultController.list);

dataVaultRouter.post('/files', upload.single('file'), DataVaultController.upload);

dataVaultRouter.get(
  '/files/:fileId',
  validate({ params: fileParamsSchema }),
  DataVaultController.getById
);

dataVaultRouter.get(
  '/files/:fileId/download',
  validate({ params: fileParamsSchema }),
  DataVaultController.download
);

dataVaultRouter.get(
  '/files/:fileId/preview',
  validate({ params: fileParamsSchema }),
  DataVaultController.preview
);

dataVaultRouter.delete(
  '/files/:fileId',
  validate({ params: fileParamsSchema }),
  DataVaultController.remove
);

dataVaultRouter.post(
  '/files/:fileId/ingest',
  validate({ params: fileParamsSchema, body: ingestFileSchema }),
  DataVaultController.ingest
);

dataVaultRouter.get('/imports', DataVaultController.listImports);
