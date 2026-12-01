import { AppError, HTTP_STATUS } from '@northactive/shared';
import { runInTenantContext } from '../../config/database.js';

/**
 * Records an immutable audit log entry inside an existing tenant transaction.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {object} event
 * @param {string} event.orgId
 * @param {string | null} [event.workspaceId]
 * @param {string | null} [event.userId]
 * @param {string} event.action
 * @param {string} event.resourceType
 * @param {string | null} [event.resourceId]
 * @param {unknown} [event.previousState]
 * @param {unknown} [event.newState]
 * @param {Record<string, unknown>} [event.metadata]
 */
export async function recordAuditEvent(
  tx,
  {
    orgId,
    workspaceId = null,
    userId = null,
    action,
    resourceType,
    resourceId = null,
    previousState = null,
    newState = null,
    metadata = {}
  }
) {
  const prevJson = previousState !== undefined && previousState !== null ? JSON.stringify(previousState) : null;
  const newJson = newState !== undefined && newState !== null ? JSON.stringify(newState) : null;
  const metaJson = JSON.stringify(metadata ?? {});

  await tx.$executeRaw`
    INSERT INTO "public"."audit_logs" (
      "id",
      "organization_id",
      "workspace_id",
      "user_id",
      "action",
      "resource_type",
      "resource_id",
      "previous_state",
      "new_state",
      "metadata"
    )
    VALUES (
      gen_random_uuid(),
      ${orgId}::uuid,
      ${workspaceId ?? null}::uuid,
      ${userId ?? null}::uuid,
      ${action},
      ${resourceType},
      ${resourceId != null ? String(resourceId) : null},
      ${prevJson}::jsonb,
      ${newJson}::jsonb,
      ${metaJson}::jsonb
    )
  `;
}

export class AuditService {
  /**
   * Lists audit logs for the active organization (org admin only).
   *
   * @param {object} ctx
   * @param {{ limit?: number, offset?: number, resourceType?: string }} [filters]
   */
  static async listAuditLogs(ctx, { limit = 50, offset = 0, resourceType } = {}) {
    return runInTenantContext({ ...ctx, workspaceId: null }, async (tx) => {
      const adminRows = await tx.$queryRaw`SELECT "public".is_org_admin() AS is_admin`;
      if (!adminRows[0]?.is_admin) {
        throw new AppError(
          'Only organization admins can view audit logs',
          HTTP_STATUS.FORBIDDEN,
          'FORBIDDEN'
        );
      }

      const normalizedType = resourceType || null;

      const logs = await tx.$queryRaw`
        SELECT
          al."id",
          al."organization_id" AS "organizationId",
          al."workspace_id" AS "workspaceId",
          al."user_id" AS "userId",
          u."email" AS "userEmail",
          u."email" AS "actorEmail",
          u."first_name" AS "actorFirstName",
          u."last_name" AS "actorLastName",
          al."action",
          al."resource_type" AS "resourceType",
          al."resource_id" AS "resourceId",
          al."previous_state" AS "previousState",
          al."new_state" AS "newState",
          al."metadata",
          al."created_at" AS "createdAt"
        FROM "public"."audit_logs" al
        LEFT JOIN "public"."users" u ON u."id" = al."user_id"
        WHERE al."organization_id" = "public".effective_org_id()
          AND (${normalizedType}::text IS NULL OR al."resource_type" = ${normalizedType}::text)
        ORDER BY al."created_at" DESC
        LIMIT ${limit}
        OFFSET ${offset}
      `;

      return logs;
    });
  }
}
