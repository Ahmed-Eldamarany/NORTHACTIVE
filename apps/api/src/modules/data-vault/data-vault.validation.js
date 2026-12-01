import { z } from 'zod';

export const IMPORT_DOMAINS = ['SALES', 'INVENTORY', 'PRODUCTS', 'CUSTOMERS', 'SUPPLIERS'];

export const fileParamsSchema = z.object({
  fileId: z.string().uuid()
});

export const ingestFileSchema = z.object({
  domain: z.enum(IMPORT_DOMAINS),
  metadata: z.record(z.unknown()).optional()
});
