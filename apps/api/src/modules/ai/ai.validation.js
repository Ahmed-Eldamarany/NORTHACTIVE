import { z } from 'zod';
import { IMPORT_DOMAINS } from '../data-vault/data-vault.validation.js';

const screenScenarioSchema = z.object({
  id: z.string().trim().max(40),
  label: z.string().trim().max(80),
  profit: z.number(),
  revenue: z.number().optional(),
  budgetUsed: z.number().optional(),
  cashBudget: z.number().optional(),
  fulfillmentPct: z.number().optional(),
  note: z.string().trim().max(240).optional()
});

export const aiPageContextSchema = z.object({
  view: z.enum(['graphs', 'list', 'kanban', 'optimizer']).optional(),
  domain: z.string().trim().max(40).optional(),
  totalValue: z.number().optional(),
  totalRecords: z.number().optional(),
  topCategory: z.string().trim().max(120).optional(),
  topCategoryAmount: z.number().optional(),
  focusLabel: z.string().trim().max(180).optional(),
  focusDetail: z.string().trim().max(400).optional(),
  chosenScenario: z.string().trim().max(40).optional(),
  scenarios: z.array(screenScenarioSchema).max(4).optional()
});

export const aiQuerySchema = z.object({
  question: z.string().trim().min(2).max(1500),
  domain: z.enum(IMPORT_DOMAINS).optional(),
  pageContext: aiPageContextSchema.optional()
});

export const aiProfileSchema = z.object({
  businessType: z.string().trim().max(200).optional().nullable(),
  productsServices: z.string().trim().max(2000).optional().nullable(),
  targetCustomers: z.string().trim().max(2000).optional().nullable(),
  businessGoals: z.string().trim().max(2000).optional().nullable()
});
