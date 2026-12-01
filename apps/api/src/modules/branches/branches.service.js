import { AppError, HTTP_STATUS, NotFoundError } from '@northactive/shared';
import { runInTenantContext } from '../../config/database.js';

async function assertOrgAdmin(tx) {
  const rows = await tx.$queryRaw`SELECT "public".is_org_admin() AS is_admin`;
  if (!rows[0]?.is_admin) {
    throw new AppError('Only organization admins can manage branches', HTTP_STATUS.FORBIDDEN, 'FORBIDDEN');
  }
}

export class BranchesService {
  /**
   * Lists branches in the organization.
   * Managers (org admins) see all org branches; regular employees see branches
   * linked to their pinned workspace (if X-Workspace-Id is set).
   */
  static async listBranches(ctx) {
    return runInTenantContext(ctx, async (tx) => {
      const adminRows = await tx.$queryRaw`SELECT "public".is_org_admin() AS is_admin`;
      const isAdmin = Boolean(adminRows[0]?.is_admin);

      if (isAdmin || !ctx.workspaceId) {
        return tx.$queryRaw`
          SELECT
            b."id",
            b."organization_id" AS "organizationId",
            b."name",
            b."code",
            b."city",
            b."country",
            b."status"::text AS "status",
            b."created_at" AS "createdAt",
            EXISTS (
              SELECT 1 FROM "public"."workspace_branches" wb
              WHERE wb."branch_id" = b."id"
                AND wb."workspace_id" = NULLIF(${ctx.workspaceId ?? ''}, '')::uuid
            ) AS "linkedToWorkspace"
          FROM "public"."branches" b
          WHERE b."deleted_at" IS NULL
          ORDER BY b."created_at" ASC
        `;
      }

      return tx.$queryRaw`
        SELECT
          b."id",
          b."organization_id" AS "organizationId",
          b."name",
          b."code",
          b."city",
          b."country",
          b."status"::text AS "status",
          b."created_at" AS "createdAt",
          true AS "linkedToWorkspace"
        FROM "public"."branches" b
        JOIN "public"."workspace_branches" wb ON wb."branch_id" = b."id"
        WHERE b."deleted_at" IS NULL
          AND wb."workspace_id" = ${ctx.workspaceId}::uuid
        ORDER BY b."created_at" ASC
      `;
    });
  }

  /**
   * Creates a new branch (org admin only) and optionally links it to the pinned workspace.
   */
  static async createBranch(ctx, data) {
    try {
      return await runInTenantContext(ctx, async (tx) => {
        await assertOrgAdmin(tx);

        const branch = await tx.branch.create({
          data: {
            organizationId: ctx.orgId,
            name: data.name,
            code: data.code.toUpperCase(),
            city: data.city ?? null,
            country: data.country ?? null,
            status: 'ACTIVE'
          }
        });

        let linkedToWorkspace = false;
        if (data.linkToWorkspace && ctx.workspaceId) {
          await tx.$executeRaw`
            INSERT INTO "public"."workspace_branches" (id, workspace_id, branch_id, organization_id)
            VALUES (gen_random_uuid(), ${ctx.workspaceId}::uuid, ${branch.id}::uuid, ${ctx.orgId}::uuid)
            ON CONFLICT (workspace_id, branch_id) DO NOTHING
          `;
          linkedToWorkspace = true;
        }

        return { ...branch, linkedToWorkspace };
      });
    } catch (err) {
      if (err?.code === 'P2002' || err?.meta?.code === '23505') {
        throw new AppError('Branch code already exists in this organization', HTTP_STATUS.CONFLICT, 'CONFLICT');
      }
      throw err;
    }
  }

  /**
   * Updates branch details or status (org admin only).
   */
  static async updateBranch(ctx, branchId, data) {
    return runInTenantContext(ctx, async (tx) => {
      await assertOrgAdmin(tx);

      const updated = await tx.branch.updateMany({
        where: { id: branchId, deletedAt: null },
        data
      });

      if (updated.count === 0) {
        throw new NotFoundError('Branch not found');
      }

      return tx.branch.findFirst({ where: { id: branchId, deletedAt: null } });
    });
  }
}
