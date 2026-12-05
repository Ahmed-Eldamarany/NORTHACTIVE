import { AppError, HTTP_STATUS, NotFoundError } from '@northactive/shared';
import { runInTenantContext } from '../../config/database.js';

/**
 * Maps PostgreSQL / Prisma errors (RLS violations, unique conflicts, FK errors)
 * to structured AppError instances.
 * @param {unknown} err
 */
function mapDatabaseError(err) {
  const pgCode = err?.meta?.code || err?.code;
  const msg = String(err?.message || '');

  if (pgCode === '42501' || msg.includes('row-level security policy')) {
    return new AppError(
      'Insufficient permissions for this workspace operation',
      HTTP_STATUS.FORBIDDEN,
      'FORBIDDEN'
    );
  }

  if (pgCode === 'P2002' || pgCode === '23505') {
    return new AppError('Resource already exists', HTTP_STATUS.CONFLICT, 'CONFLICT');
  }

  if (pgCode === 'P2003' || pgCode === '23503') {
    return new NotFoundError('Referenced workspace or organization member not found');
  }

  return err;
}

/**
 * Checks whether the current transaction context belongs to an org admin.
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @returns {Promise<boolean>}
 */
async function checkIsOrgAdmin(tx) {
  const rows = await tx.$queryRaw`SELECT "public".is_org_admin() AS is_admin`;
  return Boolean(rows[0]?.is_admin);
}

export class WorkspacesService {
  /**
   * Lists all workspaces visible to the current user in the active context.
   * @param {object} ctx
   */
  static async listWorkspaces(ctx) {
    return runInTenantContext(ctx, (tx) =>
      tx.workspace.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' }
      })
    );
  }

  /**
   * Retrieves a single workspace by ID if authorized by RLS.
   * @param {object} ctx
   * @param {string} workspaceId
   */
  static async getWorkspaceById(ctx, workspaceId) {
    const workspace = await runInTenantContext(ctx, (tx) =>
      tx.workspace.findFirst({
        where: { id: workspaceId, deletedAt: null }
      })
    );

    if (!workspace) {
      throw new NotFoundError('Workspace not found');
    }

    return workspace;
  }

  /**
   * Creates a new workspace (org admin only, enforced by RLS).
   * @param {object} ctx
   * @param {{ name: string, slug: string, isDefault?: boolean }} data
   */
  static async createWorkspace(ctx, data) {
    try {
      return await runInTenantContext({ ...ctx, workspaceId: null }, (tx) =>
        tx.workspace.create({
          data: {
            organizationId: ctx.orgId,
            name: data.name,
            slug: data.slug,
            isDefault: data.isDefault ?? false
          }
        })
      );
    } catch (err) {
      throw mapDatabaseError(err);
    }
  }

  /**
   * Updates a workspace (org admin only, enforced by RLS).
   * @param {object} ctx
   * @param {string} workspaceId
   * @param {{ name?: string, slug?: string, isDefault?: boolean }} data
   */
  static async updateWorkspace(ctx, workspaceId, data) {
    try {
      return await runInTenantContext(ctx, async (tx) => {
        const result = await tx.workspace.updateMany({
          where: { id: workspaceId, deletedAt: null },
          data
        });

        if (result.count === 0) {
          const isAdmin = await checkIsOrgAdmin(tx);
          if (!isAdmin) {
            throw new AppError(
              'Insufficient permissions to update workspace',
              HTTP_STATUS.FORBIDDEN,
              'FORBIDDEN'
            );
          }
          throw new NotFoundError('Workspace not found');
        }

        return tx.workspace.findFirst({
          where: { id: workspaceId, deletedAt: null }
        });
      });
    } catch (err) {
      throw mapDatabaseError(err);
    }
  }

  /**
   * Soft-deletes a workspace (org admin only, enforced by RLS).
   * @param {object} ctx
   * @param {string} workspaceId
   */
  static async deleteWorkspace(ctx, workspaceId) {
    try {
      return await runInTenantContext(ctx, async (tx) => {
        const result = await tx.workspace.updateMany({
          where: { id: workspaceId, deletedAt: null },
          data: { deletedAt: new Date() }
        });

        if (result.count === 0) {
          const isAdmin = await checkIsOrgAdmin(tx);
          if (!isAdmin) {
            throw new AppError(
              'Insufficient permissions to delete workspace',
              HTTP_STATUS.FORBIDDEN,
              'FORBIDDEN'
            );
          }
          throw new NotFoundError('Workspace not found');
        }

        return { id: workspaceId, deleted: true };
      });
    } catch (err) {
      throw mapDatabaseError(err);
    }
  }

  /**
   * Lists members of a workspace (visible to org admin or workspace members).
   * @param {object} ctx
   * @param {string} workspaceId
   */
  static async listWorkspaceMembers(ctx, workspaceId) {
    return runInTenantContext(ctx, async (tx) => {
      const workspace = await tx.workspace.findFirst({
        where: { id: workspaceId, deletedAt: null },
        select: { id: true }
      });

      if (!workspace) {
        throw new NotFoundError('Workspace not found');
      }

      return tx.$queryRaw`
        SELECT
          wm."id",
          wm."workspace_id" AS "workspaceId",
          wm."member_id" AS "memberId",
          wm."organization_id" AS "organizationId",
          wm."created_at" AS "createdAt",
          u."id" AS "userId",
          u."email",
          u."first_name" AS "firstName",
          u."last_name" AS "lastName"
        FROM "public"."workspace_members" wm
        JOIN "public"."organization_members" om
          ON om."id" = wm."member_id"
         AND om."organization_id" = wm."organization_id"
        JOIN "public"."users" u
          ON u."id" = om."user_id"
        WHERE wm."workspace_id" = ${workspaceId}::uuid
        ORDER BY wm."created_at" ASC
      `;
    });
  }

  /**
   * Adds an organization member to a workspace (org admin only, enforced by RLS).
   * @param {object} ctx
   * @param {string} workspaceId
   * @param {string} memberId
   */
  static async addWorkspaceMember(ctx, workspaceId, memberId) {
    try {
      return await runInTenantContext(ctx, async (tx) => {
        const rows = await tx.$queryRaw`
          INSERT INTO "public"."workspace_members" (
            "id",
            "workspace_id",
            "member_id",
            "organization_id",
            "updated_at"
          )
          VALUES (
            gen_random_uuid(),
            ${workspaceId}::uuid,
            ${memberId}::uuid,
            ${ctx.orgId}::uuid,
            CURRENT_TIMESTAMP
          )
          RETURNING
            "id",
            "workspace_id" AS "workspaceId",
            "member_id" AS "memberId",
            "organization_id" AS "organizationId",
            "created_at" AS "createdAt"
        `;
        return rows[0];
      });
    } catch (err) {
      throw mapDatabaseError(err);
    }
  }

  /**
   * Removes an organization member from a workspace (org admin only, enforced by RLS).
   * @param {object} ctx
   * @param {string} workspaceId
   * @param {string} memberId
   */
  static async removeWorkspaceMember(ctx, workspaceId, memberId) {
    try {
      return await runInTenantContext(ctx, async (tx) => {
        const deletedCount = await tx.$executeRaw`
          DELETE FROM "public"."workspace_members"
          WHERE "workspace_id" = ${workspaceId}::uuid
            AND "member_id" = ${memberId}::uuid
        `;

        if (deletedCount === 0) {
          const isAdmin = await checkIsOrgAdmin(tx);
          if (!isAdmin) {
            throw new AppError(
              'Insufficient permissions to remove workspace member',
              HTTP_STATUS.FORBIDDEN,
              'FORBIDDEN'
            );
          }
          throw new NotFoundError('Workspace membership not found');
        }

        return { workspaceId, memberId, removed: true };
      });
    } catch (err) {
      throw mapDatabaseError(err);
    }
  }
}
