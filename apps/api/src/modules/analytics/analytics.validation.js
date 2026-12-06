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

export const analyticsCompareSchema = z.object({
  cashBudget: z.coerce.number().positive().max(100000000).optional(),
  warehouseCapacity: z.coerce.number().positive().max(10000000).optional(),
  minSlaPct: z.coerce.number().min(0).max(100).optional()
});

export const analyticsOptimizeSchema = z.object({
  cashBudget: z.coerce.number().positive().max(100000000).optional(),
  warehouseCapacity: z.coerce.number().positive().max(10000000).optional(),
  minSlaPct: z.coerce.number().min(0).max(100).default(30),
  costRatio: z.coerce.number().min(0.1).max(0.95).default(0.62),
  holdingRate: z.coerce.number().min(0).max(0.3).default(0.04),
  scenario: z.enum(['balanced', 'cash_first', 'growth_first', 'zero_stockout']).default('balanced')
});
