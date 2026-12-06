import { AppError, HTTP_STATUS, NotFoundError } from '@northactive/shared';
import { getPrismaClient, runInTenantContext } from '../../config/database.js';
import { hashPassword } from '../auth/password.js';
import { recordAuditEvent } from '../audit/audit.service.js';

async function assertOrgAdmin(tx) {
  const rows = await tx.$queryRaw`SELECT "public".is_org_admin() AS is_admin`;
  if (!rows[0]?.is_admin) {
    throw new AppError(
      'Only organization admins can manage team members',
      HTTP_STATUS.FORBIDDEN,
      'FORBIDDEN'
    );
  }
}

async function findSystemRoleBySlug(tx, roleSlug) {
  const rows = await tx.$queryRaw`
    SELECT "id", "slug", "name"
    FROM "public"."roles"
    WHERE "slug" = ${roleSlug}
      AND "is_system" = true
      AND "organization_id" IS NULL
    LIMIT 1
  `;
  if (!rows[0]) {
    throw new NotFoundError(`System role "${roleSlug}" not found`);
  }
  return rows[0];
}

async function findActiveMember(tx, memberId) {
  const rows = await tx.$queryRaw`
    SELECT
      om."id",
      om."organization_id" AS "organizationId",
      om."user_id" AS "userId",
      om."status"::text AS "status",
      om."joined_at" AS "joinedAt",
      om."created_at" AS "createdAt",
      u."email",
      u."first_name" AS "firstName",
      u."last_name" AS "lastName",
      r."slug" AS "roleSlug",
      r."name" AS "roleName"
    FROM "public"."organization_members" om
    JOIN "public"."users" u ON u."id" = om."user_id"
    LEFT JOIN "public"."member_roles" mr
      ON mr."member_id" = om."id" AND mr."branch_id" IS NULL
    LEFT JOIN "public"."roles" r ON r."id" = mr."role_id"
    WHERE om."id" = ${memberId}::uuid
      AND om."organization_id" = "public".effective_org_id()
      AND om."deleted_at" IS NULL
      AND u."deleted_at" IS NULL
    LIMIT 1
  `;
  return rows[0] ?? null;
}

export class TeamService {
  /**
   * Lists active members in the current organization with their user profile and org role.
   * @param {object} ctx
   */
  static async listMembers(ctx) {
    return runInTenantContext({ ...ctx, workspaceId: null }, async (tx) => {
      const members = await tx.$queryRaw`
        SELECT
          om."id",
          om."organization_id" AS "organizationId",
          om."user_id" AS "userId",
          om."status"::text AS "status",
          om."joined_at" AS "joinedAt",
          om."created_at" AS "createdAt",
          u."email",
          u."first_name" AS "firstName",
          u."last_name" AS "lastName",
          r."slug" AS "roleSlug",
          r."name" AS "roleName",
          b."id" AS "branchId",
          b."name" AS "branchName",
          b."code" AS "branchCode"
        FROM "public"."organization_members" om
        JOIN "public"."users" u ON u."id" = om."user_id"
        LEFT JOIN LATERAL (
          SELECT mr_inner."role_id", mr_inner."branch_id"
          FROM "public"."member_roles" mr_inner
          WHERE mr_inner."member_id" = om."id"
          ORDER BY (mr_inner."branch_id" IS NULL) ASC, mr_inner."created_at" DESC
          LIMIT 1
        ) mr ON true
        LEFT JOIN "public"."roles" r ON r."id" = mr."role_id"
        LEFT JOIN "public"."branches" b ON b."id" = mr."branch_id" AND b."deleted_at" IS NULL
        WHERE om."organization_id" = "public".effective_org_id()
          AND om."deleted_at" IS NULL
          AND u."deleted_at" IS NULL
        ORDER BY om."created_at" ASC
      `;

      const overrides = await tx.$queryRaw`
        SELECT
          mpo."member_id" AS "memberId",
          mpo."permission_code" AS "code",
          mpo."effect"::text AS "effect"
        FROM "public"."member_permission_overrides" mpo
        WHERE mpo."organization_id" = "public".effective_org_id()
      `;

      const overrideMap = new Map();
      for (const row of overrides) {
        if (!overrideMap.has(row.memberId)) {
          overrideMap.set(row.memberId, { allow: [], deny: [] });
        }
        const entry = overrideMap.get(row.memberId);
        if (row.effect === 'DENY') entry.deny.push(row.code);
        else entry.allow.push(row.code);
      }

      return members.map((m) => ({
        ...m,
        permissionOverrides: overrideMap.get(m.id) ?? { allow: [], deny: [] }
      }));
    });
  }

  /**
   * Lists available system roles for team assignment.
   * @param {object} ctx
   */
  static async listRoles(ctx) {
    return runInTenantContext({ ...ctx, workspaceId: null }, async (tx) => {
      return tx.$queryRaw`
        SELECT
          "id",
          "slug",
          "name",
          "description",
          "is_system" AS "isSystem"
        FROM "public"."roles"
        WHERE "is_system" = true
          AND "organization_id" IS NULL
          AND "slug" IN ('owner', 'admin', 'manager', 'operator', 'viewer')
        ORDER BY CASE "slug"
          WHEN 'owner' THEN 1
          WHEN 'admin' THEN 2
          WHEN 'manager' THEN 3
          WHEN 'operator' THEN 4
          WHEN 'viewer' THEN 5
          ELSE 6
        END
      `;
    });
  }

  /**
   * Adds or invites a user to the organization, assigns org role and optional workspace membership,
   * and records TEAM_MEMBER_ADDED in audit_logs (org admin only).
   * @param {object} ctx
   * @param {{ email: string, firstName: string, lastName: string, password: string, roleSlug: string, branchId?: string | null, workspaceId?: string }} data
   */
  static async addMember(ctx, { email, firstName, lastName, password, roleSlug, branchId = null, workspaceId }) {
    const normalizedEmail = email.trim().toLowerCase();

    return runInTenantContext({ ...ctx, workspaceId: null }, async (tx) => {
      await assertOrgAdmin(tx);

      const role = await findSystemRoleBySlug(tx, roleSlug);

      let resolvedBranch = null;
      if (branchId) {
        const branchRows = await tx.$queryRaw`
          SELECT "id", "name", "code"
          FROM "public"."branches"
          WHERE "id" = ${branchId}::uuid
            AND "organization_id" = "public".effective_org_id()
            AND "deleted_at" IS NULL
          LIMIT 1
        `;
        if (!branchRows[0]) {
          throw new NotFoundError('Branch not found');
        }
        resolvedBranch = branchRows[0];
      }

      if (workspaceId) {
        const wsRows = await tx.$queryRaw`
          SELECT "id"
          FROM "public"."workspaces"
          WHERE "id" = ${workspaceId}::uuid
            AND "organization_id" = "public".effective_org_id()
            AND "deleted_at" IS NULL
          LIMIT 1
        `;
        if (!wsRows[0]) {
          throw new NotFoundError('Workspace not found in this organization');
        }
      }

      const adminPrisma = getPrismaClient();
      const existingUsers = await adminPrisma.$queryRaw`
        SELECT "id", "email", "first_name" AS "firstName", "last_name" AS "lastName", "status"::text AS "status"
        FROM "public"."users"
        WHERE LOWER("email") = ${normalizedEmail}
          AND "deleted_at" IS NULL
        LIMIT 1
      `;

      let user = existingUsers[0];
      if (!user) {
        const passwordHash = await hashPassword(password);
        const insertedUsers = await adminPrisma.$queryRaw`
          INSERT INTO "public"."users" (
            "id",
            "email",
            "password_hash",
            "first_name",
            "last_name",
            "status",
            "updated_at"
          )
          VALUES (
            gen_random_uuid(),
            ${normalizedEmail},
            ${passwordHash},
            ${firstName},
            ${lastName},
            'ACTIVE'::"public"."user_status",
            CURRENT_TIMESTAMP
          )
          RETURNING "id", "email", "first_name" AS "firstName", "last_name" AS "lastName", "status"::text AS "status"
        `;
        user = insertedUsers[0];
      }

      const existingMembers = await tx.$queryRaw`
        SELECT "id", "deleted_at" AS "deletedAt"
        FROM "public"."organization_members"
        WHERE "organization_id" = ${ctx.orgId}::uuid
          AND "user_id" = ${user.id}::uuid
        LIMIT 1
      `;

      let member;
      if (existingMembers[0]) {
        if (existingMembers[0].deletedAt === null) {
          throw new AppError(
            'User is already a member of this organization',
            HTTP_STATUS.CONFLICT,
            'CONFLICT'
          );
        }
        const reactivated = await tx.$queryRaw`
          UPDATE "public"."organization_members"
          SET
            "deleted_at" = NULL,
            "status" = 'ACTIVE'::"public"."member_status",
            "joined_at" = CURRENT_TIMESTAMP,
            "updated_at" = CURRENT_TIMESTAMP
          WHERE "id" = ${existingMembers[0].id}::uuid
          RETURNING "id", "organization_id" AS "organizationId", "user_id" AS "userId", "status"::text AS "status", "joined_at" AS "joinedAt", "created_at" AS "createdAt"
        `;
        member = reactivated[0];
      } else {
        const insertedMembers = await tx.$queryRaw`
          INSERT INTO "public"."organization_members" (
            "id",
            "organization_id",
            "user_id",
            "status",
            "joined_at",
            "updated_at"
          )
          VALUES (
            gen_random_uuid(),
            ${ctx.orgId}::uuid,
            ${user.id}::uuid,
            'ACTIVE'::"public"."member_status",
            CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP
          )
          RETURNING "id", "organization_id" AS "organizationId", "user_id" AS "userId", "status"::text AS "status", "joined_at" AS "joinedAt", "created_at" AS "createdAt"
        `;
        member = insertedMembers[0];
      }

      await tx.$executeRaw`
        DELETE FROM "public"."member_roles"
        WHERE "member_id" = ${member.id}::uuid
      `;

      await tx.$executeRaw`
        INSERT INTO "public"."member_roles" (
          "id",
          "member_id",
          "role_id",
          "branch_id",
          "organization_id"
        )
        VALUES (
          gen_random_uuid(),
          ${member.id}::uuid,
          ${role.id}::uuid,
          NULLIF(${resolvedBranch?.id ?? ''}, '')::uuid,
          ${ctx.orgId}::uuid
        )
      `;

      if (workspaceId) {
        await tx.$executeRaw`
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
            ${member.id}::uuid,
            ${ctx.orgId}::uuid,
            CURRENT_TIMESTAMP
          )
          ON CONFLICT ("workspace_id", "member_id") DO NOTHING
        `;
      }

      await recordAuditEvent(tx, {
        orgId: ctx.orgId,
        workspaceId: workspaceId ?? ctx.workspaceId ?? null,
        userId: ctx.userId,
        action: 'TEAM_MEMBER_ADDED',
        resourceType: 'organization_member',
        resourceId: member.id,
        previousState: null,
        newState: {
          memberId: member.id,
          userId: user.id,
          email: user.email,
          roleSlug: role.slug,
          branchId: resolvedBranch?.id ?? null,
          workspaceId: workspaceId ?? null
        },
        metadata: {}
      });

      return {
        id: member.id,
        organizationId: member.organizationId,
        userId: member.userId,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        status: member.status,
        joinedAt: member.joinedAt,
        createdAt: member.createdAt,
        roleSlug: role.slug,
        roleName: role.name,
        branchId: resolvedBranch?.id ?? null,
        branchName: resolvedBranch?.name ?? null,
        branchCode: resolvedBranch?.code ?? null,
        permissionOverrides: { allow: [], deny: [] },
        workspaceId: workspaceId ?? null
      };
    });
  }

  /**
   * Updates an organization member's org-level role and records TEAM_ROLE_UPDATED (org admin only).
   * @param {object} ctx
   * @param {string} memberId
   * @param {{ roleSlug: string }} data
   */
  static async updateMemberRole(ctx, memberId, { roleSlug, branchId }) {
    return runInTenantContext({ ...ctx, workspaceId: null }, async (tx) => {
      await assertOrgAdmin(tx);

      const existing = await findActiveMember(tx, memberId);
      if (!existing) {
        throw new NotFoundError('Team member not found');
      }

      const role = await findSystemRoleBySlug(tx, roleSlug);

      let targetBranchId = null;
      let targetBranchName = null;
      let targetBranchCode = null;

      if (branchId === undefined) {
        const currentRoleRows = await tx.$queryRaw`
          SELECT mr."branch_id" AS "branchId", b."name" AS "branchName", b."code" AS "branchCode"
          FROM "public"."member_roles" mr
          LEFT JOIN "public"."branches" b ON b."id" = mr."branch_id" AND b."deleted_at" IS NULL
          WHERE mr."member_id" = ${memberId}::uuid
          ORDER BY (mr."branch_id" IS NULL) ASC, mr."created_at" DESC
          LIMIT 1
        `;
        targetBranchId = currentRoleRows[0]?.branchId ?? null;
        targetBranchName = currentRoleRows[0]?.branchName ?? null;
        targetBranchCode = currentRoleRows[0]?.branchCode ?? null;
      } else if (branchId !== null) {
        const branchRows = await tx.$queryRaw`
          SELECT "id", "name", "code"
          FROM "public"."branches"
          WHERE "id" = ${branchId}::uuid
            AND "organization_id" = "public".effective_org_id()
            AND "deleted_at" IS NULL
          LIMIT 1
        `;
        if (!branchRows[0]) {
          throw new NotFoundError('Branch not found');
        }
        targetBranchId = branchRows[0].id;
        targetBranchName = branchRows[0].name;
        targetBranchCode = branchRows[0].code;
      }

      await tx.$executeRaw`
        DELETE FROM "public"."member_roles"
        WHERE "member_id" = ${memberId}::uuid
      `;

      await tx.$executeRaw`
        INSERT INTO "public"."member_roles" (
          "id",
          "member_id",
          "role_id",
          "branch_id",
          "organization_id"
        )
        VALUES (
          gen_random_uuid(),
          ${memberId}::uuid,
          ${role.id}::uuid,
          NULLIF(${targetBranchId ?? ''}, '')::uuid,
          ${ctx.orgId}::uuid
        )
      `;

      await recordAuditEvent(tx, {
        orgId: ctx.orgId,
        workspaceId: ctx.workspaceId ?? null,
        userId: ctx.userId,
        action: 'TEAM_ROLE_UPDATED',
        resourceType: 'organization_member',
        resourceId: memberId,
        previousState: { roleSlug: existing.roleSlug ?? null },
        newState: { roleSlug: role.slug, branchId: targetBranchId },
        metadata: { targetUserId: existing.userId }
      });

      return {
        ...existing,
        roleSlug: role.slug,
        roleName: role.name,
        branchId: targetBranchId,
        branchName: targetBranchName,
        branchCode: targetBranchCode
      };
    });
  }

  /**
   * Soft-deletes an organization member (deleted_at = CURRENT_TIMESTAMP, status = 'LEFT')
   * and records TEAM_MEMBER_REMOVED in audit_logs (org admin only).
   * @param {object} ctx
   * @param {string} memberId
   */
  static async removeMember(ctx, memberId) {
    return runInTenantContext({ ...ctx, workspaceId: null }, async (tx) => {
      await assertOrgAdmin(tx);

      const existing = await findActiveMember(tx, memberId);
      if (!existing) {
        throw new NotFoundError('Team member not found');
      }

      await tx.$executeRaw`
        UPDATE "public"."organization_members"
        SET
          "deleted_at" = CURRENT_TIMESTAMP,
          "status" = 'LEFT'::"public"."member_status",
          "updated_at" = CURRENT_TIMESTAMP
        WHERE "id" = ${memberId}::uuid
          AND "organization_id" = "public".effective_org_id()
          AND "deleted_at" IS NULL
      `;

      await recordAuditEvent(tx, {
        orgId: ctx.orgId,
        workspaceId: ctx.workspaceId ?? null,
        userId: ctx.userId,
        action: 'TEAM_MEMBER_REMOVED',
        resourceType: 'organization_member',
        resourceId: memberId,
        previousState: { status: existing.status, roleSlug: existing.roleSlug ?? null },
        newState: { status: 'LEFT', deleted: true, sessionsRevoked: true },
        metadata: { targetUserId: existing.userId }
      });

      return { id: memberId, userId: existing.userId, status: 'LEFT', removed: true };
    }).then(async (res) => {
      // Instant offboarding: terminate all active sessions for the removed user immediately.
      await getPrismaClient().$executeRaw`
        DELETE FROM "public"."user_sessions" WHERE "user_id" = ${res.userId}::uuid
      `.catch(() => {});
      return { id: res.id, status: res.status, removed: true };
    });
  }

  /**
   * Lists all available granular permissions for custom member overrides.
   */
  static async listPermissions(ctx) {
    return runInTenantContext({ ...ctx, workspaceId: null }, async (tx) => {
      return tx.$queryRaw`
        SELECT "id", "code", "module", "resource", "action", "description"
        FROM "public"."permissions"
        ORDER BY "module" ASC, "resource" ASC, "action" ASC
      `;
    });
  }

  /**
   * Replaces custom allow/deny permission overrides for a member (org admin/owner only).
   */
  static async updateMemberPermissions(ctx, memberId, { allow = [], deny = [] }) {
    return runInTenantContext({ ...ctx, workspaceId: null }, async (tx) => {
      await assertOrgAdmin(tx);

      const existing = await findActiveMember(tx, memberId);
      if (!existing) {
        throw new NotFoundError('Team member not found');
      }

      const allPerms = await tx.$queryRaw`
        SELECT "id", "code" FROM "public"."permissions"
      `;
      const permByCode = new Map(allPerms.map((p) => [p.code, p.id]));

      const cleanDeny = [...new Set(deny)].filter((code) => permByCode.has(code));
      const denySet = new Set(cleanDeny);
      const cleanAllow = [...new Set(allow)].filter((code) => permByCode.has(code) && !denySet.has(code));

      const prevOverrides = await tx.$queryRaw`
        SELECT mpo."permission_code" AS "code", mpo."effect"::text AS "effect"
        FROM "public"."member_permission_overrides" mpo
        WHERE mpo."member_id" = ${memberId}::uuid
      `;

      await tx.$executeRaw`
        DELETE FROM "public"."member_permission_overrides"
        WHERE "member_id" = ${memberId}::uuid
      `;

      for (const code of cleanAllow) {
        await tx.$executeRaw`
          INSERT INTO "public"."member_permission_overrides" (
            "id", "organization_id", "member_id", "permission_code", "effect", "updated_by", "updated_at"
          )
          VALUES (
            gen_random_uuid(),
            ${ctx.orgId}::uuid,
            ${memberId}::uuid,
            ${code},
            'ALLOW',
            ${ctx.userId}::uuid,
            NOW()
          )
        `;
      }

      for (const code of cleanDeny) {
        await tx.$executeRaw`
          INSERT INTO "public"."member_permission_overrides" (
            "id", "organization_id", "member_id", "permission_code", "effect", "updated_by", "updated_at"
          )
          VALUES (
            gen_random_uuid(),
            ${ctx.orgId}::uuid,
            ${memberId}::uuid,
            ${code},
            'DENY',
            ${ctx.userId}::uuid,
            NOW()
          )
        `;
      }

      await recordAuditEvent(tx, {
        orgId: ctx.orgId,
        workspaceId: ctx.workspaceId ?? null,
        userId: ctx.userId,
        action: 'TEAM_PERMISSIONS_UPDATED',
        resourceType: 'organization_member',
        resourceId: memberId,
        previousState: { overrides: prevOverrides },
        newState: { allow: cleanAllow, deny: cleanDeny },
        metadata: { targetUserId: existing.userId }
      });

      return {
        memberId,
        allow: cleanAllow,
        deny: cleanDeny
      };
    });
  }
}
