import { z } from 'zod';

export const SYSTEM_ROLE_SLUGS = ['owner', 'admin', 'manager', 'operator', 'viewer'];

export const memberParamsSchema = z.object({
  memberId: z.string().uuid()
});

export const addMemberSchema = z.object({
  email: z.string().trim().email().max(255),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  password: z.string().min(8).max(128),
  roleSlug: z.enum(['owner', 'admin', 'manager', 'operator', 'viewer']),
  workspaceId: z.string().uuid().optional()
});

export const updateMemberRoleSchema = z.object({
  roleSlug: z.enum(['owner', 'admin', 'manager', 'operator', 'viewer'])
});
