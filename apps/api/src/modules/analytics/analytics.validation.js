import { z } from 'zod';
import { IMPORT_DOMAINS } from '../data-vault/data-vault.validation.js';

export const analyticsFilterQuerySchema = z.object({
  domain: z.enum(IMPORT_DOMAINS).optional()
});

export const analyticsRecordsQuerySchema = z.object({
  domain: z.enum(IMPORT_DOMAINS).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0)
});
