import { z } from 'zod';

export const listAuditLogsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  resourceType: z.string().trim().min(1).max(100).optional()
});
