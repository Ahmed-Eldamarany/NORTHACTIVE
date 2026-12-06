import { z } from 'zod';

export const CONNECT_PROVIDERS = ['shopify', 'woocommerce', 'salla', 'zid', 'biometric', 'custom'];
export const WEBHOOK_EVENT_STATUSES = ['received', 'processed', 'failed', 'ignored'];

export const createConnectionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  provider: z.enum(CONNECT_PROVIDERS).default('custom'),
  targetBranchId: z.string().uuid().nullable().optional()
});

export const updateConnectionSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    isActive: z.boolean().optional(),
    targetBranchId: z.string().uuid().nullable().optional()
  })
  .refine(
    (data) => data.name !== undefined || data.isActive !== undefined || data.targetBranchId !== undefined,
    { message: 'At least one field must be provided for update' }
  );

export const connectionParamsSchema = z.object({
  id: z.string().uuid()
});

export const eventParamsSchema = z.object({
  id: z.string().uuid()
});

export const listEventsQuerySchema = z.object({
  connectionId: z.string().uuid().optional(),
  status: z.enum(WEBHOOK_EVENT_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional()
});

export const ingestParamsSchema = z.object({
  token: z.string().trim().min(8).max(64)
});
