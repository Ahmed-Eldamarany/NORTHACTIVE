import { z } from 'zod';
import { IMPORT_DOMAINS } from '../data-vault/data-vault.validation.js';

export const aiQuerySchema = z.object({
  question: z.string().trim().min(2).max(1000),
  domain: z.enum(IMPORT_DOMAINS).optional()
});
