import { z } from 'zod';

const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase alphanumeric with hyphens');

export const workspaceParamsSchema = z.object({
  workspaceId: z.string().uuid()
});

export const workspaceMemberParamsSchema = z.object({
  workspaceId: z.string().uuid(),
  memberId: z.string().uuid()
});

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(255),
  slug: slugSchema,
  isDefault: z.boolean().optional()
});

export const updateWorkspaceSchema = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
    slug: slugSchema.optional(),
    isDefault: z.boolean().optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update'
  });

export const addWorkspaceMemberSchema = z.object({
  memberId: z.string().uuid()
});
