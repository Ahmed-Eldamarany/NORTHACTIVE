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
      return tx.$queryRaw`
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
        WHERE om."organization_id" = "public".effective_org_id()
          AND om."deleted_at" IS NULL
          AND u."deleted_at" IS NULL
        ORDER BY om."created_at" ASC
      `;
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
   * @param {{ email: string, firstName: string, lastName: string, password: string, roleSlug: string, workspaceId?: string }} data
   */
  static async addMember(ctx, { email, firstName, lastName, password, roleSlug, workspaceId }) {
    const normalizedEmail = email.trim().toLowerCase();

    return runInTenantContext({ ...ctx, workspaceId: null }, async (tx) => {
      await assertOrgAdmin(tx);

      const role = await findSystemRoleBySlug(tx, roleSlug);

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
          AND "branch_id" IS NULL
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
          NULL,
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
  static async updateMemberRole(ctx, memberId, { roleSlug }) {
    return runInTenantContext({ ...ctx, workspaceId: null }, async (tx) => {
      await assertOrgAdmin(tx);

      const existing = await findActiveMember(tx, memberId);
      if (!existing) {
        throw new NotFoundError('Team member not found');
      }

      const role = await findSystemRoleBySlug(tx, roleSlug);

      await tx.$executeRaw`
        DELETE FROM "public"."member_roles"
        WHERE "member_id" = ${memberId}::uuid
          AND "branch_id" IS NULL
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
          NULL,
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
        newState: { roleSlug: role.slug },
        metadata: { targetUserId: existing.userId }
      });

      return {
        ...existing,
        roleSlug: role.slug,
        roleName: role.name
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
}
