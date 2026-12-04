import crypto from 'node:crypto';
import { AppError, HTTP_STATUS } from '@northactive/shared';
import { getAppPrismaClient, getPrismaClient } from '../../config/database.js';
import { BillingService } from '../billing/billing.service.js';
import { hashPassword, verifyPassword } from './password.js';

const SESSION_TTL_HOURS = 24;

function sha256Hex(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateSessionToken() {
  const token = crypto.randomBytes(32).toString('hex');
  return { token, hash: sha256Hex(token) };
}

function extractBearerToken(req) {
  const authHeader = req.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  return bearer || (req.get('x-session-token') || '').trim();
}

export class AuthService {
  /**
   * Registers a new user, provisions their organization, default workspace,
   * owner role, and starts an authenticated DB session.
   */
  static async register({
    firstName,
    lastName,
    email,
    password,
    organizationName,
    workspaceName,
    ipAddress = null,
    userAgent = null
  }) {
    const prisma = getPrismaClient();
    const appPrisma = getAppPrismaClient();
    const normalizedEmail = email.trim().toLowerCase();

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true }
    });
    if (existing) {
      throw new AppError('An account with this email already exists', HTTP_STATUS.CONFLICT, 'EMAIL_EXISTS');
    }

    const passwordHash = await hashPassword(password);
    const orgTitle = organizationName?.trim() || `${firstName.trim()} Organization`;
    const wsTitle = workspaceName?.trim() || 'Main Workspace';
    const baseSlug = orgTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'org';
    const uniqueSuffix = crypto.randomBytes(3).toString('hex');
    const orgSlug = `${baseSlug.slice(0, 40)}-${uniqueSuffix}`;
    const wsSlug = `main-${uniqueSuffix}`;

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          status: 'ACTIVE'
        }
      });

      const organization = await tx.organization.create({
        data: {
          name: orgTitle,
          slug: orgSlug
        }
      });

      const workspace = await tx.workspace.create({
        data: {
          organizationId: organization.id,
          name: wsTitle,
          slug: wsSlug,
          isDefault: true
        }
      });

      const orgMember = await tx.organizationMember.create({
        data: {
          organizationId: organization.id,
          userId: user.id,
          status: 'ACTIVE',
          joinedAt: new Date()
        }
      });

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
          ${workspace.id}::uuid,
          ${orgMember.id}::uuid,
          ${organization.id}::uuid,
          CURRENT_TIMESTAMP
        )
      `;

      const ownerRole = await tx.role.findFirst({
        where: { slug: 'owner' },
        select: { id: true }
      });
      if (ownerRole) {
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
            ${orgMember.id}::uuid,
            ${ownerRole.id}::uuid,
            NULL,
            ${organization.id}::uuid
          )
        `;
      }

      return { user, organization, workspace };
    });

    await BillingService.provisionTrialSubscription(created.workspace.id).catch(() => {});

    const { token, hash } = generateSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

    await appPrisma.$queryRaw`
      SELECT * FROM "public".auth_create_session(
        ${created.user.id}::uuid,
        ${hash}::varchar,
        ${expiresAt}::timestamptz,
        ${ipAddress}::varchar,
        ${userAgent}::text
      )
    `;

    return {
      accessToken: token,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: created.user.id,
        email: created.user.email,
        firstName: created.user.firstName,
        lastName: created.user.lastName,
        isSuperadmin: false
      },
      organizations: [
        {
          id: created.organization.id,
          name: created.organization.name,
          slug: created.organization.slug
        }
      ]
    };
  }

  /**
   * Authenticates a user by email and password and creates a DB session.
   */
  static async login({ email, password, ipAddress = null, userAgent = null }) {
    const appPrisma = getAppPrismaClient();
    const users = await appPrisma.$queryRaw`
      SELECT * FROM "public".auth_get_user_by_email(${email}::varchar)
    `;

    const user = users[0];
    if (!user || user.out_status !== 'ACTIVE') {
      throw new AppError('Invalid email or password', HTTP_STATUS.UNAUTHORIZED, 'INVALID_CREDENTIALS');
    }

    const passwordValid = await verifyPassword(password, user.out_password_hash);
    if (!passwordValid) {
      throw new AppError('Invalid email or password', HTTP_STATUS.UNAUTHORIZED, 'INVALID_CREDENTIALS');
    }

    const { token, hash } = generateSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

    await appPrisma.$queryRaw`
      SELECT * FROM "public".auth_create_session(
        ${user.out_user_id}::uuid,
        ${hash}::varchar,
        ${expiresAt}::timestamptz,
        ${ipAddress}::varchar,
        ${userAgent}::text
      )
    `;

    const orgRows = await appPrisma.$queryRaw`
      SELECT * FROM "public".auth_get_user_organizations(${user.out_user_id}::uuid)
    `;

    return {
      accessToken: token,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: user.out_user_id,
        email: user.out_email,
        firstName: user.out_first_name,
        lastName: user.out_last_name,
        isSuperadmin: user.out_is_superadmin
      },
      organizations: orgRows.map((o) => ({
        id: o.out_organization_id,
        name: o.out_name,
        slug: o.out_slug
      }))
    };
  }

  /**
   * Returns the authenticated user's active session profile.
   */
  static async getMe(req) {
    const rawToken = extractBearerToken(req);
    if (!rawToken) {
      throw new AppError('Authentication required', HTTP_STATUS.UNAUTHORIZED, 'UNAUTHORIZED');
    }

    const appPrisma = getAppPrismaClient();
    const rows = await appPrisma.$queryRaw`
      SELECT * FROM "public".auth_get_session(${sha256Hex(rawToken)}::varchar)
    `;

    const session = rows[0];
    if (!session) {
      throw new AppError('Invalid or expired session', HTTP_STATUS.UNAUTHORIZED, 'UNAUTHORIZED');
    }

    return {
      sessionId: session.out_session_id,
      expiresAt: session.out_expires_at,
      user: {
        id: session.out_user_id,
        email: session.out_email,
        firstName: session.out_first_name,
        lastName: session.out_last_name,
        isSuperadmin: session.out_is_superadmin
      }
    };
  }

  /**
   * Rotates the current session token atomically via auth_rotate_session().
   */
  static async refresh(req) {
    const rawToken = extractBearerToken(req);
    if (!rawToken) {
      throw new AppError('Authentication required', HTTP_STATUS.UNAUTHORIZED, 'UNAUTHORIZED');
    }

    const oldHash = sha256Hex(rawToken);
    const { token: newToken, hash: newHash } = generateSessionToken();
    const newExpiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);
    const ipAddress = req.ip || null;
    const userAgent = req.get('user-agent') || null;

    const appPrisma = getAppPrismaClient();
    try {
      await appPrisma.$queryRaw`
        SELECT * FROM "public".auth_rotate_session(
          ${oldHash}::varchar,
          ${newHash}::varchar,
          ${newExpiresAt}::timestamptz,
          ${ipAddress}::varchar,
          ${userAgent}::text
        )
      `;
    } catch {
      throw new AppError('Invalid or expired session', HTTP_STATUS.UNAUTHORIZED, 'UNAUTHORIZED');
    }

    return {
      accessToken: newToken,
      expiresAt: newExpiresAt.toISOString()
    };
  }

  /**
   * Revokes the current session token via auth_revoke_session().
   */
  static async logout(req) {
    const rawToken = extractBearerToken(req);
    if (!rawToken) {
      throw new AppError('Authentication required', HTTP_STATUS.UNAUTHORIZED, 'UNAUTHORIZED');
    }

    const appPrisma = getAppPrismaClient();
    const rows = await appPrisma.$queryRaw`
      SELECT "public".auth_revoke_session(${sha256Hex(rawToken)}::varchar) AS revoked
    `;

    return { revoked: Boolean(rows[0]?.revoked) };
  }
}
