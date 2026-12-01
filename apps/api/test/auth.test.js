import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { getAppPrismaClient, getPrismaClient } from '../src/config/database.js';
import { hashPassword } from '../src/modules/auth/password.js';

const SUPER_DB_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/northactive_dev?schema=public';

describe('Auth & Session Management APIs', () => {
  const app = createApp();
  let superPrisma;
  let org, ws, user, member;
  const email = `auth-test-${Date.now()}@northactive.test`;
  const password = 'StrongTestPassword!2026';

  before(async () => {
    superPrisma = new PrismaClient({ datasources: { db: { url: SUPER_DB_URL } } });
    const roleAdmin = await superPrisma.role.findFirstOrThrow({
      where: { slug: 'admin', isSystem: true }
    });

    org = await superPrisma.organization.create({
      data: { name: 'Auth Test Org', slug: `auth-org-${Date.now()}` }
    });
    ws = await superPrisma.workspace.create({
      data: { organizationId: org.id, name: 'Auth Test WS', slug: 'auth-ws', isDefault: true }
    });
    user = await superPrisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(password),
        firstName: 'Auth',
        lastName: 'Tester',
        status: 'ACTIVE'
      }
    });
    member = await superPrisma.organizationMember.create({
      data: { organizationId: org.id, userId: user.id, status: 'ACTIVE' }
    });
    await superPrisma.$executeRaw`
      INSERT INTO "public"."member_roles" (id, member_id, role_id, branch_id, organization_id)
      VALUES (gen_random_uuid(), ${member.id}::uuid, ${roleAdmin.id}::uuid, NULL, ${org.id}::uuid)
    `;
  });

  after(async () => {
    try {
      if (user?.id) {
        await superPrisma.$executeRaw`DELETE FROM "public"."user_sessions" WHERE user_id = ${user.id}::uuid`;
      }
      if (org?.id) {
        await superPrisma.$executeRaw`DELETE FROM "public"."member_roles" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."organization_members" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."workspaces" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."organizations" WHERE id = ${org.id}::uuid`;
      }
      if (user?.id) {
        await superPrisma.$executeRaw`DELETE FROM "public"."users" WHERE id = ${user.id}::uuid`;
      }
    } finally {
      await superPrisma?.$disconnect();
      await getAppPrismaClient().$disconnect();
      await getPrismaClient().$disconnect();
    }
  });

  it('rejects invalid credentials on POST /api/v1/auth/login', async () => {
    const badPass = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'WrongPassword' });
    assert.equal(badPass.status, 401);

    const badEmail = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nonexistent@northactive.test', password });
    assert.equal(badEmail.status, 401);
  });

  it('logs in, fetches /me, accesses /workspaces, rotates token on /refresh, and revokes on /logout', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });
    assert.equal(loginRes.status, 200);
    const { accessToken, user: loggedUser, organizations } = loginRes.body.data;
    assert.ok(accessToken);
    assert.equal(loggedUser.email, email);
    assert.ok(Array.isArray(organizations));
    assert.equal(organizations[0].id, org.id);

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.data.user.id, user.id);

    // Token works seamlessly with Stage 3 Workspace RLS
    const wsRes = await request(app)
      .get('/api/v1/workspaces')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-Organization-Id', org.id);
    assert.equal(wsRes.status, 200);
    assert.equal(wsRes.body.data.length, 1);
    assert.equal(wsRes.body.data[0].id, ws.id);

    // Rotate session token
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${accessToken}`);
    assert.equal(refreshRes.status, 200);
    const newToken = refreshRes.body.data.accessToken;
    assert.ok(newToken);
    assert.notEqual(newToken, accessToken);

    // Old token must be rejected
    const oldMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    assert.equal(oldMe.status, 401);

    // Logout revokes new token
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${newToken}`);
    assert.equal(logoutRes.status, 200);
    assert.equal(logoutRes.body.data.revoked, true);

    const afterLogoutMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${newToken}`);
    assert.equal(afterLogoutMe.status, 401);
  });
});
