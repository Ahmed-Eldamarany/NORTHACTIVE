import crypto from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { getAppPrismaClient, getPrismaClient } from '../src/config/database.js';

const SUPER_DB_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/northactive_dev?schema=public';

function sha256(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

describe('Stage 3: Workspace Authorization & APIs', () => {
  const app = createApp();
  let superPrisma;

  let orgA, orgB;
  let wsA1, wsA2, wsB1;
  let userAdminA, userMemberA, userNonMemberA, userAdminB;
  let memberAdminA, memberRegularA, memberNonWsA, memberAdminB;

  const tokAdminA = `stage3-admin-a-${Date.now()}`;
  const tokMemberA = `stage3-member-a-${Date.now()}`;
  const tokNonMemberA = `stage3-nonmem-a-${Date.now()}`;
  const tokAdminB = `stage3-admin-b-${Date.now()}`;

  const createdWorkspaceIds = [];

  before(async () => {
    superPrisma = new PrismaClient({ datasources: { db: { url: SUPER_DB_URL } } });
    const suffix = Date.now();

    const [roleAdmin, roleOperator, roleViewer] = await Promise.all([
      superPrisma.role.findFirstOrThrow({ where: { slug: 'admin', isSystem: true } }),
      superPrisma.role.findFirstOrThrow({ where: { slug: 'operator', isSystem: true } }),
      superPrisma.role.findFirstOrThrow({ where: { slug: 'viewer', isSystem: true } })
    ]);

    orgA = await superPrisma.organization.create({
      data: { name: 'Stage3 API Org A', slug: `s3-api-org-a-${suffix}` }
    });
    orgB = await superPrisma.organization.create({
      data: { name: 'Stage3 API Org B', slug: `s3-api-org-b-${suffix}` }
    });

    wsA1 = await superPrisma.workspace.create({
      data: { organizationId: orgA.id, name: 'Org A WS 1', slug: 'ws-a1', isDefault: true }
    });
    wsA2 = await superPrisma.workspace.create({
      data: { organizationId: orgA.id, name: 'Org A WS 2', slug: 'ws-a2', isDefault: false }
    });
    wsB1 = await superPrisma.workspace.create({
      data: { organizationId: orgB.id, name: 'Org B WS 1', slug: 'ws-b1', isDefault: true }
    });
    createdWorkspaceIds.push(wsA1.id, wsA2.id, wsB1.id);

    userAdminA = await superPrisma.user.create({
      data: {
        email: `s3-admin-a-${suffix}@northactive.test`,
        passwordHash: 'hash',
        firstName: 'Admin',
        lastName: 'Alpha'
      }
    });
    userMemberA = await superPrisma.user.create({
      data: {
        email: `s3-member-a-${suffix}@northactive.test`,
        passwordHash: 'hash',
        firstName: 'Member',
        lastName: 'Alpha'
      }
    });
    userNonMemberA = await superPrisma.user.create({
      data: {
        email: `s3-nonmem-a-${suffix}@northactive.test`,
        passwordHash: 'hash',
        firstName: 'NonMem',
        lastName: 'Alpha'
      }
    });
    userAdminB = await superPrisma.user.create({
      data: {
        email: `s3-admin-b-${suffix}@northactive.test`,
        passwordHash: 'hash',
        firstName: 'Admin',
        lastName: 'Beta'
      }
    });

    memberAdminA = await superPrisma.organizationMember.create({
      data: { organizationId: orgA.id, userId: userAdminA.id, status: 'ACTIVE' }
    });
    memberRegularA = await superPrisma.organizationMember.create({
      data: { organizationId: orgA.id, userId: userMemberA.id, status: 'ACTIVE' }
    });
    memberNonWsA = await superPrisma.organizationMember.create({
      data: { organizationId: orgA.id, userId: userNonMemberA.id, status: 'ACTIVE' }
    });
    memberAdminB = await superPrisma.organizationMember.create({
      data: { organizationId: orgB.id, userId: userAdminB.id, status: 'ACTIVE' }
    });

    await superPrisma.$executeRaw`
      INSERT INTO "public"."member_roles" (id, member_id, role_id, branch_id, organization_id) VALUES
        (gen_random_uuid(), ${memberAdminA.id}::uuid,   ${roleAdmin.id}::uuid,    NULL, ${orgA.id}::uuid),
        (gen_random_uuid(), ${memberRegularA.id}::uuid, ${roleOperator.id}::uuid, NULL, ${orgA.id}::uuid),
        (gen_random_uuid(), ${memberNonWsA.id}::uuid,   ${roleViewer.id}::uuid,   NULL, ${orgA.id}::uuid),
        (gen_random_uuid(), ${memberAdminB.id}::uuid,   ${roleAdmin.id}::uuid,    NULL, ${orgB.id}::uuid)
    `;

    // Admin A in wsA1 and wsA2; Regular A in wsA1 only
    await superPrisma.$executeRaw`
      INSERT INTO "public"."workspace_members" (id, workspace_id, member_id, organization_id, updated_at) VALUES
        (gen_random_uuid(), ${wsA1.id}::uuid, ${memberAdminA.id}::uuid,   ${orgA.id}::uuid, CURRENT_TIMESTAMP),
        (gen_random_uuid(), ${wsA2.id}::uuid, ${memberAdminA.id}::uuid,   ${orgA.id}::uuid, CURRENT_TIMESTAMP),
        (gen_random_uuid(), ${wsA1.id}::uuid, ${memberRegularA.id}::uuid, ${orgA.id}::uuid, CURRENT_TIMESTAMP)
    `;

    await superPrisma.$executeRaw`
      INSERT INTO "public"."user_sessions" (user_id, session_token_hash, expires_at) VALUES
        (${userAdminA.id}::uuid,     ${sha256(tokAdminA)},     CURRENT_TIMESTAMP + interval '1 hour'),
        (${userMemberA.id}::uuid,    ${sha256(tokMemberA)},    CURRENT_TIMESTAMP + interval '1 hour'),
        (${userNonMemberA.id}::uuid, ${sha256(tokNonMemberA)}, CURRENT_TIMESTAMP + interval '1 hour'),
        (${userAdminB.id}::uuid,     ${sha256(tokAdminB)},     CURRENT_TIMESTAMP + interval '1 hour')
    `;
  });

  after(async () => {
    try {
      const userIds = [userAdminA?.id, userMemberA?.id, userNonMemberA?.id, userAdminB?.id].filter(Boolean);
      const orgIds = [orgA?.id, orgB?.id].filter(Boolean);
      if (userIds.length) {
        await superPrisma.$executeRaw`DELETE FROM "public"."user_sessions" WHERE user_id = ANY(${userIds}::uuid[])`;
      }
      if (orgIds.length) {
        await superPrisma.$executeRaw`DELETE FROM "public"."workspace_members" WHERE organization_id = ANY(${orgIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."member_roles" WHERE organization_id = ANY(${orgIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."organization_members" WHERE organization_id = ANY(${orgIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."workspaces" WHERE organization_id = ANY(${orgIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."organizations" WHERE id = ANY(${orgIds}::uuid[])`;
      }
      if (userIds.length) {
        await superPrisma.$executeRaw`DELETE FROM "public"."users" WHERE id = ANY(${userIds}::uuid[])`;
      }
    } finally {
      await superPrisma?.$disconnect();
      await getAppPrismaClient().$disconnect();
      await getPrismaClient().$disconnect();
    }
  });

  it('rejects unauthenticated and invalid-tenant requests', async () => {
    const noAuth = await request(app).get('/api/v1/workspaces');
    assert.equal(noAuth.status, 401);

    const badOrg = await request(app)
      .get('/api/v1/workspaces')
      .set('Authorization', `Bearer ${tokAdminA}`);
    assert.equal(badOrg.status, 400);

    const wrongOrg = await request(app)
      .get('/api/v1/workspaces')
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgB.id);
    assert.equal(wrongOrg.status, 403);
  });

  it('allows org admin to list, create, update, manage members, and soft-delete workspaces', async () => {
    const listRes = await request(app)
      .get('/api/v1/workspaces')
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.length, 2);

    const createRes = await request(app)
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .send({ name: 'Org A WS 3', slug: 'ws-a3' });
    assert.equal(createRes.status, 201);
    const wsA3Id = createRes.body.data.id;
    createdWorkspaceIds.push(wsA3Id);

    const updateRes = await request(app)
      .patch(`/api/v1/workspaces/${wsA3Id}`)
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .send({ name: 'Org A WS 3 Renamed' });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.name, 'Org A WS 3 Renamed');

    const addMemRes = await request(app)
      .post(`/api/v1/workspaces/${wsA3Id}/members`)
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .send({ memberId: memberNonWsA.id });
    assert.equal(addMemRes.status, 201);

    const listMemRes = await request(app)
      .get(`/api/v1/workspaces/${wsA3Id}/members`)
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(listMemRes.status, 200);
    assert.equal(listMemRes.body.data.length, 1);

    const rmMemRes = await request(app)
      .delete(`/api/v1/workspaces/${wsA3Id}/members/${memberNonWsA.id}`)
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(rmMemRes.status, 200);

    const delRes = await request(app)
      .delete(`/api/v1/workspaces/${wsA3Id}`)
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.data.deleted, true);
  });

  it('scopes regular member to assigned workspaces and denies admin mutations', async () => {
    const listRes = await request(app)
      .get('/api/v1/workspaces')
      .set('Authorization', `Bearer ${tokMemberA}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.length, 1);
    assert.equal(listRes.body.data[0].id, wsA1.id);

    const otherWsRes = await request(app)
      .get(`/api/v1/workspaces/${wsA2.id}`)
      .set('Authorization', `Bearer ${tokMemberA}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(otherWsRes.status, 404);

    const createRes = await request(app)
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${tokMemberA}`)
      .set('X-Organization-Id', orgA.id)
      .send({ name: 'Should Fail', slug: 'should-fail' });
    assert.equal(createRes.status, 403);

    const updateRes = await request(app)
      .patch(`/api/v1/workspaces/${wsA1.id}`)
      .set('Authorization', `Bearer ${tokMemberA}`)
      .set('X-Organization-Id', orgA.id)
      .send({ name: 'Hacked' });
    assert.equal(updateRes.status, 403);

    const addMemRes = await request(app)
      .post(`/api/v1/workspaces/${wsA1.id}/members`)
      .set('Authorization', `Bearer ${tokMemberA}`)
      .set('X-Organization-Id', orgA.id)
      .send({ memberId: memberNonWsA.id });
    assert.equal(addMemRes.status, 403);
  });

  it('enforces pinned X-Workspace-Id isolation against another workspace in the same org (Test 6D)', async () => {
    const pinnedList = await request(app)
      .get('/api/v1/workspaces')
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA1.id);
    assert.equal(pinnedList.status, 200);
    assert.equal(pinnedList.body.data.length, 1);
    assert.equal(pinnedList.body.data[0].id, wsA1.id);

    const otherWsGet = await request(app)
      .get(`/api/v1/workspaces/${wsA2.id}`)
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA1.id);
    assert.equal(otherWsGet.status, 404);

    const otherWsMembersGet = await request(app)
      .get(`/api/v1/workspaces/${wsA2.id}/members`)
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA1.id);
    assert.equal(otherWsMembersGet.status, 404);

    const otherWsAddMember = await request(app)
      .post(`/api/v1/workspaces/${wsA2.id}/members`)
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA1.id)
      .send({ memberId: memberNonWsA.id });
    assert.equal(otherWsAddMember.status, 403);
  });
});
