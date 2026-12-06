import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { getAppPrismaClient, getPrismaClient } from '../src/config/database.js';
import { hashPassword } from '../src/modules/auth/password.js';

const SUPER_DB_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/northactive_dev?schema=public';

describe('Multi-Branch Operations API (/api/v1/branches)', () => {
  const app = createApp();
  let superPrisma;
  let org, ws1, ws2, adminUser, empUser, adminMember, empMember;
  const adminEmail = `br-admin-${Date.now()}@northactive.test`;
  const empEmail = `br-emp-${Date.now()}@northactive.test`;
  const password = 'BranchPassword!2026';

  before(async () => {
    superPrisma = new PrismaClient({ datasources: { db: { url: SUPER_DB_URL } } });
    const [roleAdmin, roleOperator] = await Promise.all([
      superPrisma.role.findFirstOrThrow({ where: { slug: 'admin', isSystem: true } }),
      superPrisma.role.findFirstOrThrow({ where: { slug: 'operator', isSystem: true } })
    ]);

    org = await superPrisma.organization.create({
      data: { name: 'Branch Test Org', slug: `br-org-${Date.now()}` }
    });
    ws1 = await superPrisma.workspace.create({
      data: { organizationId: org.id, name: 'Riyadh Ops', slug: 'riyadh-ops', isDefault: true }
    });
    ws2 = await superPrisma.workspace.create({
      data: { organizationId: org.id, name: 'Jeddah Ops', slug: 'jeddah-ops', isDefault: false }
    });

    const hash = await hashPassword(password);
    adminUser = await superPrisma.user.create({
      data: { email: adminEmail, passwordHash: hash, firstName: 'Branch', lastName: 'Admin', status: 'ACTIVE' }
    });
    empUser = await superPrisma.user.create({
      data: { email: empEmail, passwordHash: hash, firstName: 'Branch', lastName: 'Employee', status: 'ACTIVE' }
    });

    adminMember = await superPrisma.organizationMember.create({
      data: { organizationId: org.id, userId: adminUser.id, status: 'ACTIVE' }
    });
    empMember = await superPrisma.organizationMember.create({
      data: { organizationId: org.id, userId: empUser.id, status: 'ACTIVE' }
    });

    await superPrisma.$executeRaw`
      INSERT INTO "public"."member_roles" (id, member_id, role_id, branch_id, organization_id) VALUES
        (gen_random_uuid(), ${adminMember.id}::uuid, ${roleAdmin.id}::uuid, NULL, ${org.id}::uuid),
        (gen_random_uuid(), ${empMember.id}::uuid,   ${roleOperator.id}::uuid, NULL, ${org.id}::uuid)
    `;
    await superPrisma.$executeRaw`
      INSERT INTO "public"."workspace_members" (id, workspace_id, member_id, organization_id, updated_at) VALUES
        (gen_random_uuid(), ${ws1.id}::uuid, ${adminMember.id}::uuid, ${org.id}::uuid, CURRENT_TIMESTAMP),
        (gen_random_uuid(), ${ws2.id}::uuid, ${adminMember.id}::uuid, ${org.id}::uuid, CURRENT_TIMESTAMP),
        (gen_random_uuid(), ${ws1.id}::uuid, ${empMember.id}::uuid,   ${org.id}::uuid, CURRENT_TIMESTAMP)
    `;
  });

  after(async () => {
    try {
      const userIds = [adminUser?.id, empUser?.id].filter(Boolean);
      if (userIds.length) {
        await superPrisma.$executeRaw`DELETE FROM "public"."user_sessions" WHERE user_id = ANY(${userIds}::uuid[])`;
      }
      if (org?.id) {
        await superPrisma.$executeRaw`DELETE FROM "public"."workspace_branches" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."branches" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."workspace_members" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."member_roles" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."organization_members" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."workspaces" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."organizations" WHERE id = ${org.id}::uuid`;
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

  it('allows manager to create/update branches and scopes employee to workspace-linked branches', async () => {
    const adminLogin = await request(app).post('/api/v1/auth/login').send({ email: adminEmail, password });
    const empLogin = await request(app).post('/api/v1/auth/login').send({ email: empEmail, password });
    const adminToken = adminLogin.body.data.accessToken;
    const empToken = empLogin.body.data.accessToken;

    // Manager creates Branch 1 linked to ws1
    const br1Res = await request(app)
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id)
      .send({ name: 'Riyadh Main Store', code: 'RUH-01', city: 'Riyadh', linkToWorkspace: true });
    assert.equal(br1Res.status, 201);
    assert.equal(br1Res.body.data.linkedToWorkspace, true);

    // Manager creates Branch 2 linked to ws2
    const br2Res = await request(app)
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws2.id)
      .send({ name: 'Jeddah Hub', code: 'JED-01', city: 'Jeddah', linkToWorkspace: true });
    assert.equal(br2Res.status, 201);

    // Manager sees both branches
    const adminList = await request(app)
      .get('/api/v1/branches')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id);
    assert.equal(adminList.status, 200);
    assert.equal(adminList.body.data.length, 2);

    // Employee pinned to ws1 sees ONLY Riyadh Main Store (not Jeddah Hub)
    const empList = await request(app)
      .get('/api/v1/branches')
      .set('Authorization', `Bearer ${empToken}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id);
    assert.equal(empList.status, 200);
    assert.equal(empList.body.data.length, 1);
    assert.equal(empList.body.data[0].code, 'RUH-01');

    // Employee cannot create or update branches
    const empCreate = await request(app)
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${empToken}`)
      .set('X-Organization-Id', org.id)
      .send({ name: 'Unauthorized', code: 'UNAUTH-1' });
    assert.equal(empCreate.status, 403);

    // Manager can update branch status and branch profile (manager, phone, address)
    const updRes = await request(app)
      .patch(`/api/v1/branches/${br1Res.body.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .send({
        status: 'INACTIVE',
        managerMemberId: adminMember.id,
        phone: '+966501112233',
        address: 'King Fahd Rd, Riyadh'
      });
    assert.equal(updRes.status, 200);
    assert.equal(updRes.body.data.status, 'INACTIVE');
    assert.equal(updRes.body.data.managerMemberId, adminMember.id);
    assert.equal(updRes.body.data.managerName, 'Branch Admin');
    assert.equal(updRes.body.data.phone, '+966501112233');
    assert.equal(updRes.body.data.address, 'King Fahd Rd, Riyadh');
  });
});
