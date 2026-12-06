import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { getAppPrismaClient, getPrismaClient } from '../src/config/database.js';
import { hashPassword } from '../src/modules/auth/password.js';

const SUPER_DB_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/northactive_dev?schema=public';

describe('Team Management & Audit Trail API (/api/v1/team, /api/v1/audit-logs)', () => {
  const app = createApp();
  let superPrisma;
  let orgA, orgB, wsA, adminAUser, opAUser, adminBUser;
  let adminAMember, opAMember, adminBMember;
  const createdUserIds = [];

  const ts = Date.now();
  const adminAEmail = `ta-admin-a-${ts}@northactive.test`;
  const opAEmail = `ta-op-a-${ts}@northactive.test`;
  const adminBEmail = `ta-admin-b-${ts}@northactive.test`;
  const invitedEmail = `ta-invited-${ts}@northactive.test`;
  const password = 'TeamAudit!2026';

  before(async () => {
    superPrisma = new PrismaClient({ datasources: { db: { url: SUPER_DB_URL } } });
    const [roleAdmin, roleOperator] = await Promise.all([
      superPrisma.role.findFirstOrThrow({ where: { slug: 'admin', isSystem: true } }),
      superPrisma.role.findFirstOrThrow({ where: { slug: 'operator', isSystem: true } })
    ]);

    orgA = await superPrisma.organization.create({
      data: { name: 'Team Audit Org A', slug: `ta-org-a-${ts}` }
    });
    orgB = await superPrisma.organization.create({
      data: { name: 'Team Audit Org B', slug: `ta-org-b-${ts}` }
    });
    wsA = await superPrisma.workspace.create({
      data: { organizationId: orgA.id, name: 'Org A Default WS', slug: 'org-a-ws', isDefault: true }
    });

    const hash = await hashPassword(password);
    adminAUser = await superPrisma.user.create({
      data: { email: adminAEmail, passwordHash: hash, firstName: 'Admin', lastName: 'Alpha', status: 'ACTIVE' }
    });
    opAUser = await superPrisma.user.create({
      data: { email: opAEmail, passwordHash: hash, firstName: 'Op', lastName: 'Alpha', status: 'ACTIVE' }
    });
    adminBUser = await superPrisma.user.create({
      data: { email: adminBEmail, passwordHash: hash, firstName: 'Admin', lastName: 'Beta', status: 'ACTIVE' }
    });
    createdUserIds.push(adminAUser.id, opAUser.id, adminBUser.id);

    adminAMember = await superPrisma.organizationMember.create({
      data: { organizationId: orgA.id, userId: adminAUser.id, status: 'ACTIVE' }
    });
    opAMember = await superPrisma.organizationMember.create({
      data: { organizationId: orgA.id, userId: opAUser.id, status: 'ACTIVE' }
    });
    adminBMember = await superPrisma.organizationMember.create({
      data: { organizationId: orgB.id, userId: adminBUser.id, status: 'ACTIVE' }
    });

    await superPrisma.$executeRaw`
      INSERT INTO "public"."member_roles" (id, member_id, role_id, branch_id, organization_id) VALUES
        (gen_random_uuid(), ${adminAMember.id}::uuid, ${roleAdmin.id}::uuid, NULL, ${orgA.id}::uuid),
        (gen_random_uuid(), ${opAMember.id}::uuid,    ${roleOperator.id}::uuid, NULL, ${orgA.id}::uuid),
        (gen_random_uuid(), ${adminBMember.id}::uuid, ${roleAdmin.id}::uuid, NULL, ${orgB.id}::uuid)
    `;

    await superPrisma.$executeRaw`
      INSERT INTO "public"."workspace_members" (id, workspace_id, member_id, organization_id, updated_at) VALUES
        (gen_random_uuid(), ${wsA.id}::uuid, ${adminAMember.id}::uuid, ${orgA.id}::uuid, CURRENT_TIMESTAMP),
        (gen_random_uuid(), ${wsA.id}::uuid, ${opAMember.id}::uuid,    ${orgA.id}::uuid, CURRENT_TIMESTAMP)
    `;
  });

  after(async () => {
    try {
      const orgIds = [orgA?.id, orgB?.id].filter(Boolean);
      const invitedUsers = await superPrisma.user.findMany({
        where: { email: invitedEmail },
        select: { id: true }
      });
      const allUserIds = [...createdUserIds, ...invitedUsers.map((u) => u.id)];

      if (allUserIds.length) {
        await superPrisma.$executeRaw`DELETE FROM "public"."user_sessions" WHERE user_id = ANY(${allUserIds}::uuid[])`;
      }
      if (orgIds.length) {
        await superPrisma.$executeRaw`DELETE FROM "public"."member_permission_overrides" WHERE organization_id = ANY(${orgIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."workspace_members" WHERE organization_id = ANY(${orgIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."member_roles" WHERE organization_id = ANY(${orgIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."branches" WHERE organization_id = ANY(${orgIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."organization_members" WHERE organization_id = ANY(${orgIds}::uuid[])`;
      }
      if (orgB?.id) {
        await superPrisma.$executeRaw`DELETE FROM "public"."workspaces" WHERE organization_id = ${orgB.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."organizations" WHERE id = ${orgB.id}::uuid`;
      }
      if (adminBUser?.id) {
        await superPrisma.$executeRaw`DELETE FROM "public"."users" WHERE id = ${adminBUser.id}::uuid`;
      }
    } finally {
      await superPrisma?.$disconnect();
      await getAppPrismaClient().$disconnect();
      await getPrismaClient().$disconnect();
    }
  });

  it('supports admin member add, role update, soft-delete, and audit trail queries', async () => {
    const adminLogin = await request(app).post('/api/v1/auth/login').send({ email: adminAEmail, password });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.body.data.accessToken;

    // 1. List roles
    const rolesRes = await request(app)
      .get('/api/v1/team/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(rolesRes.status, 200);
    const slugs = rolesRes.body.data.map((r) => r.slug);
    assert.deepEqual(slugs, ['owner', 'admin', 'manager', 'operator', 'viewer']);

    // 2. List initial members
    const initialMembersRes = await request(app)
      .get('/api/v1/team/members')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(initialMembersRes.status, 200);
    assert.equal(initialMembersRes.body.data.length, 2);

    // 3. Add/invite new member with workspaceId
    const addRes = await request(app)
      .post('/api/v1/team/members')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgA.id)
      .send({
        email: invitedEmail,
        firstName: 'Invited',
        lastName: 'User',
        password,
        roleSlug: 'operator',
        workspaceId: wsA.id
      });
    assert.equal(addRes.status, 201);
    const newMemberId = addRes.body.data.id;
    assert.equal(addRes.body.data.email, invitedEmail);
    assert.equal(addRes.body.data.roleSlug, 'operator');
    assert.equal(addRes.body.data.workspaceId, wsA.id);

    // Verify invited user can log in
    const invitedLogin = await request(app).post('/api/v1/auth/login').send({ email: invitedEmail, password });
    assert.equal(invitedLogin.status, 200);

    // 4. Update member role to manager
    const patchRes = await request(app)
      .patch(`/api/v1/team/members/${newMemberId}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgA.id)
      .send({ roleSlug: 'manager' });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.roleSlug, 'manager');

    // 5. Soft-delete member
    const delRes = await request(app)
      .delete(`/api/v1/team/members/${newMemberId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.data.status, 'LEFT');

    // Verify member is no longer returned in active list
    const afterDelMembers = await request(app)
      .get('/api/v1/team/members')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(afterDelMembers.status, 200);
    assert.equal(afterDelMembers.body.data.length, 2);

    // 6. Query audit logs
    const auditRes = await request(app)
      .get('/api/v1/audit-logs?limit=10&offset=0&resourceType=organization_member')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(auditRes.status, 200);
    const actions = auditRes.body.data.map((l) => l.action);
    assert.ok(actions.includes('TEAM_MEMBER_ADDED'));
    assert.ok(actions.includes('TEAM_ROLE_UPDATED'));
    assert.ok(actions.includes('TEAM_MEMBER_REMOVED'));
  });

  it('denies non-admin users with 403 on admin team & audit endpoints', async () => {
    const opLogin = await request(app).post('/api/v1/auth/login').send({ email: opAEmail, password });
    assert.equal(opLogin.status, 200);
    const opToken = opLogin.body.data.accessToken;

    // Non-admin CAN list members and roles
    const listRes = await request(app)
      .get('/api/v1/team/members')
      .set('Authorization', `Bearer ${opToken}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(listRes.status, 200);

    // Non-admin CANNOT add member
    const addRes = await request(app)
      .post('/api/v1/team/members')
      .set('Authorization', `Bearer ${opToken}`)
      .set('X-Organization-Id', orgA.id)
      .send({
        email: `unauth-${ts}@northactive.test`,
        firstName: 'No',
        lastName: 'Access',
        password,
        roleSlug: 'viewer'
      });
    assert.equal(addRes.status, 403);

    // Non-admin CANNOT update role
    const patchRes = await request(app)
      .patch(`/api/v1/team/members/${adminAMember.id}/role`)
      .set('Authorization', `Bearer ${opToken}`)
      .set('X-Organization-Id', orgA.id)
      .send({ roleSlug: 'viewer' });
    assert.equal(patchRes.status, 403);

    // Non-admin CANNOT remove member
    const delRes = await request(app)
      .delete(`/api/v1/team/members/${adminAMember.id}`)
      .set('Authorization', `Bearer ${opToken}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(delRes.status, 403);

    // Non-admin CANNOT read audit logs
    const auditRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${opToken}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(auditRes.status, 403);
  });

  it('enforces cross-org isolation between Org A and Org B', async () => {
    const adminBLogin = await request(app).post('/api/v1/auth/login').send({ email: adminBEmail, password });
    assert.equal(adminBLogin.status, 200);
    const adminBToken = adminBLogin.body.data.accessToken;

    // Org B admin cannot access Org A with X-Organization-Id = orgA.id
    const crossList = await request(app)
      .get('/api/v1/team/members')
      .set('Authorization', `Bearer ${adminBToken}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(crossList.status, 403);

    // Org B admin querying Org B sees only Org B members
    const orgBMembers = await request(app)
      .get('/api/v1/team/members')
      .set('Authorization', `Bearer ${adminBToken}`)
      .set('X-Organization-Id', orgB.id);
    assert.equal(orgBMembers.status, 200);
    assert.equal(orgBMembers.body.data.length, 1);
    assert.equal(orgBMembers.body.data[0].email, adminBEmail);

    // Org B admin cannot update or delete Org A's memberId
    const crossPatch = await request(app)
      .patch(`/api/v1/team/members/${opAMember.id}/role`)
      .set('Authorization', `Bearer ${adminBToken}`)
      .set('X-Organization-Id', orgB.id)
      .send({ roleSlug: 'viewer' });
    assert.equal(crossPatch.status, 404);

    const crossDelete = await request(app)
      .delete(`/api/v1/team/members/${opAMember.id}`)
      .set('Authorization', `Bearer ${adminBToken}`)
      .set('X-Organization-Id', orgB.id);
    assert.equal(crossDelete.status, 404);

    // Org B audit logs contain zero Org A events
    const orgBAudit = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${adminBToken}`)
      .set('X-Organization-Id', orgB.id);
    assert.equal(orgBAudit.status, 200);
    assert.equal(orgBAudit.body.data.length, 0);
  });

  it('supports branch-scoped member assignment and custom permission overrides', async () => {
    const adminALogin = await request(app).post('/api/v1/auth/login').send({ email: adminAEmail, password });
    const adminAToken = adminALogin.body.data.accessToken;

    const brRes = await request(app)
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA.id)
      .send({ name: 'Org A Branch', code: 'OAB-01', city: 'Riyadh' });
    assert.equal(brRes.status, 201);
    const branchId = brRes.body.data.id;

    // Assign opAMember to the branch as manager
    const assignRes = await request(app)
      .patch(`/api/v1/team/members/${opAMember.id}/role`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('X-Organization-Id', orgA.id)
      .send({ roleSlug: 'manager', branchId });
    assert.equal(assignRes.status, 200);
    assert.equal(assignRes.body.data.branchId, branchId);
    assert.equal(assignRes.body.data.roleSlug, 'manager');

    // List permissions
    const permsRes = await request(app)
      .get('/api/v1/team/permissions')
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(permsRes.status, 200);
    assert.ok(Array.isArray(permsRes.body.data) && permsRes.body.data.length > 0);

    const firstCode = permsRes.body.data[0].code;
    const secondCode = permsRes.body.data[1]?.code;

    // Apply custom permission overrides
    const putPerms = await request(app)
      .put(`/api/v1/team/members/${opAMember.id}/permissions`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('X-Organization-Id', orgA.id)
      .send({
        allow: [firstCode],
        deny: secondCode ? [secondCode] : []
      });
    assert.equal(putPerms.status, 200);
    assert.deepEqual(putPerms.body.data.allow, [firstCode]);

    // Verify GET /team/members returns branch & permissionOverrides
    const membersRes = await request(app)
      .get('/api/v1/team/members')
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(membersRes.status, 200);
    const updatedOp = membersRes.body.data.find((m) => m.id === opAMember.id);
    assert.equal(updatedOp.branchId, branchId);
    assert.equal(updatedOp.branchCode, 'OAB-01');
    assert.deepEqual(updatedOp.permissionOverrides.allow, [firstCode]);
  });
});
