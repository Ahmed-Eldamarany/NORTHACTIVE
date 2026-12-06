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
            b."phone",
            b."address",
            b."manager_member_id" AS "managerMemberId",
            NULLIF(TRIM(COALESCE(mu."first_name", '') || ' ' || COALESCE(mu."last_name", '')), '') AS "managerName",
            mu."email" AS "managerEmail",
            b."status"::text AS "status",
            b."created_at" AS "createdAt",
            EXISTS (
              SELECT 1 FROM "public"."workspace_branches" wb
              WHERE wb."branch_id" = b."id"
                AND wb."workspace_id" = NULLIF(${ctx.workspaceId ?? ''}, '')::uuid
            ) AS "linkedToWorkspace"
          FROM "public"."branches" b
          LEFT JOIN "public"."organization_members" mgr ON mgr."id" = b."manager_member_id" AND mgr."deleted_at" IS NULL
          LEFT JOIN "public"."users" mu ON mu."id" = mgr."user_id"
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
          b."phone",
          b."address",
          b."manager_member_id" AS "managerMemberId",
          NULLIF(TRIM(COALESCE(mu."first_name", '') || ' ' || COALESCE(mu."last_name", '')), '') AS "managerName",
          mu."email" AS "managerEmail",
          b."status"::text AS "status",
          b."created_at" AS "createdAt",
          true AS "linkedToWorkspace"
        FROM "public"."branches" b
        JOIN "public"."workspace_branches" wb ON wb."branch_id" = b."id"
        LEFT JOIN "public"."organization_members" mgr ON mgr."id" = b."manager_member_id" AND mgr."deleted_at" IS NULL
        LEFT JOIN "public"."users" mu ON mu."id" = mgr."user_id"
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

        if (data.managerMemberId) {
          const mgr = await tx.$queryRaw`
            SELECT id FROM "public"."organization_members"
            WHERE id = ${data.managerMemberId}::uuid
              AND organization_id = ${ctx.orgId}::uuid
              AND deleted_at IS NULL
            LIMIT 1
          `;
          if (mgr.length === 0) {
            throw new NotFoundError('Branch manager not found in organization');
          }
        }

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

        if (data.phone !== undefined || data.address !== undefined || data.managerMemberId !== undefined) {
          await tx.$executeRaw`
            UPDATE "public"."branches"
            SET
              phone = ${data.phone ?? null},
              address = ${data.address ?? null},
              manager_member_id = NULLIF(${data.managerMemberId ?? ''}, '')::uuid,
              updated_at = NOW()
            WHERE id = ${branch.id}::uuid
          `;
        }

        let linkedToWorkspace = false;
        if (data.linkToWorkspace && ctx.workspaceId) {
          await tx.$executeRaw`
            INSERT INTO "public"."workspace_branches" (id, workspace_id, branch_id, organization_id)
            VALUES (gen_random_uuid(), ${ctx.workspaceId}::uuid, ${branch.id}::uuid, ${ctx.orgId}::uuid)
            ON CONFLICT (workspace_id, branch_id) DO NOTHING
          `;
          linkedToWorkspace = true;
        }

        const [hydrated] = await tx.$queryRaw`
          SELECT
            b."id", b."organization_id" AS "organizationId", b."name", b."code", b."city", b."country",
            b."phone", b."address", b."manager_member_id" AS "managerMemberId",
            NULLIF(TRIM(COALESCE(mu."first_name", '') || ' ' || COALESCE(mu."last_name", '')), '') AS "managerName",
            mu."email" AS "managerEmail",
            b."status"::text AS "status", b."created_at" AS "createdAt"
          FROM "public"."branches" b
          LEFT JOIN "public"."organization_members" mgr ON mgr."id" = b."manager_member_id" AND mgr."deleted_at" IS NULL
          LEFT JOIN "public"."users" mu ON mu."id" = mgr."user_id"
          WHERE b."id" = ${branch.id}::uuid
          LIMIT 1
        `;

        return { ...(hydrated || branch), linkedToWorkspace };
      });
    } catch (err) {
      if (err?.code === 'P2002' || err?.meta?.code === '23505') {
        throw new AppError('Branch code already exists in this organization', HTTP_STATUS.CONFLICT, 'CONFLICT');
      }
      throw err;
    }
  }

  /**
   * Updates branch details, profile, manager, or status (org admin only).
   */
  static async updateBranch(ctx, branchId, data) {
    return runInTenantContext(ctx, async (tx) => {
      await assertOrgAdmin(tx);

      const existing = await tx.$queryRaw`
        SELECT id FROM "public"."branches"
        WHERE id = ${branchId}::uuid AND deleted_at IS NULL
        LIMIT 1
      `;
      if (existing.length === 0) {
        throw new NotFoundError('Branch not found');
      }

      if (data.managerMemberId) {
        const mgr = await tx.$queryRaw`
          SELECT id FROM "public"."organization_members"
          WHERE id = ${data.managerMemberId}::uuid
            AND organization_id = ${ctx.orgId}::uuid
            AND deleted_at IS NULL
          LIMIT 1
        `;
        if (mgr.length === 0) {
          throw new NotFoundError('Branch manager not found in organization');
        }
      }

      const prismaData = {};
      if (data.name !== undefined) prismaData.name = data.name;
      if (data.code !== undefined) prismaData.code = data.code.toUpperCase();
      if (data.city !== undefined) prismaData.city = data.city;
      if (data.country !== undefined) prismaData.country = data.country;
      if (data.status !== undefined) prismaData.status = data.status;

      if (Object.keys(prismaData).length > 0) {
        await tx.branch.updateMany({
          where: { id: branchId, deletedAt: null },
          data: prismaData
        });
      }

      const hasPhone = Object.prototype.hasOwnProperty.call(data, 'phone');
      const hasAddress = Object.prototype.hasOwnProperty.call(data, 'address');
      const hasManager = Object.prototype.hasOwnProperty.call(data, 'managerMemberId');

      if (hasPhone || hasAddress || hasManager) {
        await tx.$executeRaw`
          UPDATE "public"."branches"
          SET
            phone = CASE WHEN ${hasPhone} THEN ${data.phone ?? null} ELSE phone END,
            address = CASE WHEN ${hasAddress} THEN ${data.address ?? null} ELSE address END,
            manager_member_id = CASE
              WHEN ${hasManager} THEN NULLIF(${data.managerMemberId ?? ''}, '')::uuid
              ELSE manager_member_id
            END,
            updated_at = NOW()
          WHERE id = ${branchId}::uuid AND deleted_at IS NULL
        `;
      }

      const [hydrated] = await tx.$queryRaw`
        SELECT
          b."id", b."organization_id" AS "organizationId", b."name", b."code", b."city", b."country",
          b."phone", b."address", b."manager_member_id" AS "managerMemberId",
          NULLIF(TRIM(COALESCE(mu."first_name", '') || ' ' || COALESCE(mu."last_name", '')), '') AS "managerName",
          mu."email" AS "managerEmail",
          b."status"::text AS "status", b."created_at" AS "createdAt"
        FROM "public"."branches" b
        LEFT JOIN "public"."organization_members" mgr ON mgr."id" = b."manager_member_id" AND mgr."deleted_at" IS NULL
        LEFT JOIN "public"."users" mu ON mu."id" = mgr."user_id"
        WHERE b."id" = ${branchId}::uuid AND b."deleted_at" IS NULL
        LIMIT 1
      `;

      return hydrated;
    });
  }
}
