import { z } from 'zod';

export const branchParamsSchema = z.object({
  branchId: z.string().uuid()
});

export const createBranchSchema = z.object({
  name: z.string().trim().min(1).max(255),
  code: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .regex(/^[A-Za-z0-9_-]+$/, 'Code must be alphanumeric with hyphens or underscores'),
  city: z.string().trim().max(100).optional(),
  country: z.string().trim().max(100).optional(),
  linkToWorkspace: z.boolean().optional()
});

export const updateBranchSchema = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
    city: z.string().trim().max(100).optional(),
    country: z.string().trim().max(100).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update'
  });
