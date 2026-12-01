import crypto from 'node:crypto';
import { z } from 'zod';
import { AppError, BadRequestError, HTTP_STATUS } from '@northactive/shared';
import { runInTenantContext } from '../config/database.js';

const uuidSchema = z.string().uuid();

/**
 * Extracts and validates session credentials and tenant headers,
 * then verifies the session and organization membership via PostgreSQL
 * SECURITY DEFINER context functions.
 */
export async function requireTenantContext(req, _res, next) {
  try {
    const authHeader = req.get('authorization') || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const rawToken = bearerToken || (req.get('x-session-token') || '').trim();

    if (!rawToken) {
      throw new AppError('Authentication required', HTTP_STATUS.UNAUTHORIZED, 'UNAUTHORIZED');
    }

    const rawOrgId = (req.get('x-organization-id') || '').trim();
    const orgParsed = uuidSchema.safeParse(rawOrgId);
    if (!orgParsed.success) {
      throw new BadRequestError('Valid X-Organization-Id header is required');
    }

    const rawWorkspaceId = (req.get('x-workspace-id') || '').trim();
    let workspaceId = null;
    if (rawWorkspaceId) {
      const wsParsed = uuidSchema.safeParse(rawWorkspaceId);
      if (!wsParsed.success) {
        throw new BadRequestError('X-Workspace-Id header must be a valid UUID');
      }
      workspaceId = wsParsed.data;
    }

    const sessionTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const resolved = await runInTenantContext(
      { sessionTokenHash, orgId: orgParsed.data, workspaceId },
      async (tx) => {
        const rows = await tx.$queryRaw`
          SELECT
            "public".effective_user_id() AS user_id,
            "public".effective_org_id() AS org_id
        `;
        return rows[0] || { user_id: null, org_id: null };
      }
    );

    if (!resolved.user_id) {
      throw new AppError('Invalid or expired session', HTTP_STATUS.UNAUTHORIZED, 'UNAUTHORIZED');
    }

    if (!resolved.org_id) {
      throw new AppError('Access denied to this organization', HTTP_STATUS.FORBIDDEN, 'FORBIDDEN');
    }

    req.tenantContext = {
      sessionTokenHash,
      userId: resolved.user_id,
      orgId: resolved.org_id,
      workspaceId
    };

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Ensures the request has a pinned workspace (X-Workspace-Id) in tenantContext.
 */
export function requirePinnedWorkspace(req, _res, next) {
  if (!req.tenantContext?.workspaceId) {
    return next(new BadRequestError('X-Workspace-Id header is required for this resource'));
  }
  return next();
}
