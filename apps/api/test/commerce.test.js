import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { getAppPrismaClient, getPrismaClient } from '../src/config/database.js';
import { hashPassword } from '../src/modules/auth/password.js';

const SUPER_DB_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/northactive_dev?schema=public';

describe('Commerce API (/api/v1/commerce)', () => {
  const app = createApp();
  let superPrisma;
  let org, ws1, ws2, adminUser, adminMember, branchA, branchB;
  const adminEmail = `commerce-admin-${Date.now()}@northactive.test`;
  const password = 'CommercePassword!2026';

  let adminToken;
  let productId;
  let transferId;

  before(async () => {
    superPrisma = new PrismaClient({ datasources: { db: { url: SUPER_DB_URL } } });
    const roleAdmin = await superPrisma.role.findFirstOrThrow({
      where: { slug: 'admin', isSystem: true }
    });

    org = await superPrisma.organization.create({
      data: { name: 'Commerce Test Org', slug: `com-org-${Date.now()}` }
    });
    ws1 = await superPrisma.workspace.create({
      data: { organizationId: org.id, name: 'Commerce WS1', slug: 'commerce-ws1', isDefault: true }
    });
    ws2 = await superPrisma.workspace.create({
      data: { organizationId: org.id, name: 'Commerce WS2', slug: 'commerce-ws2', isDefault: false }
    });

    const hash = await hashPassword(password);
    adminUser = await superPrisma.user.create({
      data: { email: adminEmail, passwordHash: hash, firstName: 'Commerce', lastName: 'Admin', status: 'ACTIVE' }
    });

    adminMember = await superPrisma.organizationMember.create({
      data: { organizationId: org.id, userId: adminUser.id, status: 'ACTIVE' }
    });

    await superPrisma.$executeRaw`
      INSERT INTO "public"."member_roles" (id, member_id, role_id, branch_id, organization_id)
      VALUES (gen_random_uuid(), ${adminMember.id}::uuid, ${roleAdmin.id}::uuid, NULL, ${org.id}::uuid)
    `;

    await superPrisma.$executeRaw`
      INSERT INTO "public"."workspace_members" (id, workspace_id, member_id, organization_id, updated_at) VALUES
        (gen_random_uuid(), ${ws1.id}::uuid, ${adminMember.id}::uuid, ${org.id}::uuid, CURRENT_TIMESTAMP),
        (gen_random_uuid(), ${ws2.id}::uuid, ${adminMember.id}::uuid, ${org.id}::uuid, CURRENT_TIMESTAMP)
    `;

    branchA = await superPrisma.branch.create({
      data: { organizationId: org.id, name: 'Riyadh Flagship', code: `RUH-${Date.now() % 10000}`, status: 'ACTIVE' }
    });
    branchB = await superPrisma.branch.create({
      data: { organizationId: org.id, name: 'Jeddah Hub', code: `JED-${Date.now() % 10000}`, status: 'ACTIVE' }
    });

    const loginRes = await request(app).post('/api/v1/auth/login').send({ email: adminEmail, password });
    assert.equal(loginRes.status, 200);
    adminToken = loginRes.body.data.accessToken;
  });

  after(async () => {
    try {
      const wsIds = [ws1?.id, ws2?.id].filter(Boolean);
      if (wsIds.length) {
        await superPrisma.$executeRaw`DELETE FROM "public"."sales_orders" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."branch_transfers" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."branch_inventory" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."products" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
      }
      if (adminUser?.id) {
        await superPrisma.$executeRaw`DELETE FROM "public"."user_sessions" WHERE user_id = ${adminUser.id}::uuid`;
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
      if (adminUser?.id) {
        await superPrisma.$executeRaw`DELETE FROM "public"."users" WHERE id = ${adminUser.id}::uuid`;
      }
    } finally {
      await superPrisma?.$disconnect();
      await getAppPrismaClient().$disconnect();
      await getPrismaClient().$disconnect();
    }
  });

  function wsReq(method, path, workspaceId = ws1.id) {
    const agent = request(app);
    return agent[method](`/api/v1/commerce${path}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', workspaceId);
  }

  it('requires X-Workspace-Id header', async () => {
    const res = await request(app)
      .get('/api/v1/commerce/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id);
    assert.equal(res.status, 400);
  });

  it('creates and lists products in the pinned workspace', async () => {
    const createRes = await wsReq('post', '/products').send({
      sku: 'SKU-1001',
      name: 'Espresso Machine',
      unitPrice: 1250.5
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.sku, 'SKU-1001');
    assert.equal(createRes.body.data.unitPrice, 1250.5);
    productId = createRes.body.data.id;

    // Duplicate SKU in same workspace returns 409
    const dupRes = await wsReq('post', '/products').send({
      sku: 'SKU-1001',
      name: 'Duplicate',
      unitPrice: 100
    });
    assert.equal(dupRes.status, 409);

    const listRes = await wsReq('get', '/products');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.length, 1);
    assert.equal(listRes.body.data[0].id, productId);
  });

  it('upserts branch inventory and flags lowStock accurately', async () => {
    const upA = await wsReq('post', '/inventory').send({
      branchId: branchA.id,
      productId,
      quantity: 10,
      reorderLevel: 4
    });
    assert.equal(upA.status, 200);
    assert.equal(upA.body.data.quantity, 10);
    assert.equal(upA.body.data.lowStock, false);

    const upB = await wsReq('post', '/inventory').send({
      branchId: branchB.id,
      productId,
      quantity: 2,
      reorderLevel: 5
    });
    assert.equal(upB.status, 200);
    assert.equal(upB.body.data.lowStock, true);

    const invRes = await wsReq('get', '/inventory');
    assert.equal(invRes.status, 200);
    assert.equal(invRes.body.data.length, 2);
  });

  it('records a sale, deducts inventory atomically, and rejects insufficient stock', async () => {
    const failRes = await wsReq('post', '/sales').send({
      branchId: branchA.id,
      productId,
      quantity: 50
    });
    assert.equal(failRes.status, 400);
    assert.equal(failRes.body.error.code, 'BAD_REQUEST');

    const saleRes = await wsReq('post', '/sales').send({
      branchId: branchA.id,
      productId,
      quantity: 3
    });
    assert.equal(saleRes.status, 201);
    assert.equal(saleRes.body.data.quantity, 3);
    assert.equal(saleRes.body.data.unitPrice, 1250.5);
    assert.equal(saleRes.body.data.totalAmount, 3751.5);

    const invRes = await wsReq('get', '/inventory');
    const rowA = invRes.body.data.find((r) => r.branchId === branchA.id);
    assert.equal(rowA.quantity, 7);

    const salesRes = await wsReq('get', '/sales');
    assert.equal(salesRes.status, 200);
    assert.equal(salesRes.body.data.length, 1);
  });

  it('creates and completes a branch transfer atomically', async () => {
    const createTr = await wsReq('post', '/transfers').send({
      fromBranchId: branchA.id,
      toBranchId: branchB.id,
      productId,
      quantity: 4
    });
    assert.equal(createTr.status, 201);
    assert.equal(createTr.body.data.status, 'PENDING');
    transferId = createTr.body.data.id;

    const completeRes = await wsReq('post', `/transfers/${transferId}/complete`);
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.body.data.status, 'COMPLETED');
    assert.ok(completeRes.body.data.completedAt);

    // Completing again fails with 400
    const repeatRes = await wsReq('post', `/transfers/${transferId}/complete`);
    assert.equal(repeatRes.status, 400);

    const invRes = await wsReq('get', '/inventory');
    const rowA = invRes.body.data.find((r) => r.branchId === branchA.id);
    const rowB = invRes.body.data.find((r) => r.branchId === branchB.id);
    assert.equal(rowA.quantity, 3);
    assert.equal(rowA.lowStock, true);
    assert.equal(rowB.quantity, 6);
    assert.equal(rowB.lowStock, false);

    const listTr = await wsReq('get', '/transfers');
    assert.equal(listTr.status, 200);
    assert.equal(listTr.body.data.length, 1);
    assert.equal(listTr.body.data[0].status, 'COMPLETED');
  });

  it('enforces workspace RLS isolation across all commerce tables', async () => {
    const [prods, inv, sales, transfers] = await Promise.all([
      wsReq('get', '/products', ws2.id),
      wsReq('get', '/inventory', ws2.id),
      wsReq('get', '/sales', ws2.id),
      wsReq('get', '/transfers', ws2.id)
    ]);

    assert.equal(prods.status, 200);
    assert.equal(prods.body.data.length, 0);
    assert.equal(inv.status, 200);
    assert.equal(inv.body.data.length, 0);
    assert.equal(sales.status, 200);
    assert.equal(sales.body.data.length, 0);
    assert.equal(transfers.status, 200);
    assert.equal(transfers.body.data.length, 0);

    // Cannot complete ws1 transfer from ws2
    const crossComplete = await wsReq('post', `/transfers/${transferId}/complete`, ws2.id);
    assert.equal(crossComplete.status, 404);
  });
});
