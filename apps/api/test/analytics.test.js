import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { getAppPrismaClient, getPrismaClient } from '../src/config/database.js';
import { closeQueues, getIngestionQueue } from '../src/config/queues.js';
import { deleteObject } from '../src/config/storage.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { closeWorkerPool } from '../../worker/src/config/database.js';
import { processIngestionJob } from '../../worker/src/processors/ingestion.processor.js';

const SUPER_DB_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/northactive_dev?schema=public';

describe('Normalized Analytics & Dashboard APIs (End-to-End Pipeline)', () => {
  const app = createApp();
  let superPrisma;

  let org, ws1, ws2, user, member;
  let uploadedFile;
  const email = `analytics-test-${Date.now()}@northactive.test`;
  const password = 'AnalyticsPassword!2026';

  before(async () => {
    superPrisma = new PrismaClient({ datasources: { db: { url: SUPER_DB_URL } } });
    const roleAdmin = await superPrisma.role.findFirstOrThrow({
      where: { slug: 'admin', isSystem: true }
    });

    org = await superPrisma.organization.create({
      data: { name: 'Analytics Org', slug: `analytics-org-${Date.now()}` }
    });
    ws1 = await superPrisma.workspace.create({
      data: { organizationId: org.id, name: 'Analytics WS 1', slug: 'analytics-ws-1', isDefault: true }
    });
    ws2 = await superPrisma.workspace.create({
      data: { organizationId: org.id, name: 'Analytics WS 2', slug: 'analytics-ws-2', isDefault: false }
    });
    user = await superPrisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(password),
        firstName: 'Analytics',
        lastName: 'User',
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
    await superPrisma.$executeRaw`
      INSERT INTO "public"."workspace_members" (id, workspace_id, member_id, organization_id, updated_at) VALUES
        (gen_random_uuid(), ${ws1.id}::uuid, ${member.id}::uuid, ${org.id}::uuid, CURRENT_TIMESTAMP),
        (gen_random_uuid(), ${ws2.id}::uuid, ${member.id}::uuid, ${org.id}::uuid, CURRENT_TIMESTAMP)
    `;
  });

  after(async () => {
    try {
      if (uploadedFile) {
        await deleteObject({ bucket: uploadedFile.bucket, key: uploadedFile.storageKey }).catch(() => {});
      }
      if (user?.id) {
        await superPrisma.$executeRaw`DELETE FROM "public"."user_sessions" WHERE user_id = ${user.id}::uuid`;
      }
      if (org?.id) {
        const wsIds = [ws1?.id, ws2?.id].filter(Boolean);
        if (wsIds.length) {
          await superPrisma.$executeRaw`DELETE FROM "public"."sales_orders" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
          await superPrisma.$executeRaw`DELETE FROM "public"."branch_inventory" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
          await superPrisma.$executeRaw`DELETE FROM "public"."products" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
          await superPrisma.$executeRaw`DELETE FROM "public"."ingested_records" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
          await superPrisma.$executeRaw`DELETE FROM "public"."import_jobs" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
          await superPrisma.$executeRaw`DELETE FROM "public"."file_records" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
        }
        await superPrisma.$executeRaw`DELETE FROM "public"."branches" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."workspace_members" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."member_roles" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."organization_members" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."workspaces" WHERE organization_id = ${org.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."organizations" WHERE id = ${org.id}::uuid`;
      }
      if (user?.id) {
        await superPrisma.$executeRaw`DELETE FROM "public"."users" WHERE id = ${user.id}::uuid`;
      }
    } finally {
      await closeQueues();
      await closeWorkerPool();
      await superPrisma?.$disconnect();
      await getAppPrismaClient().$disconnect();
      await getPrismaClient().$disconnect();
    }
  });

  it('ingests CSV via Data Vault + Worker and serves summary, records, and timeseries under RLS', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });
    assert.equal(loginRes.status, 200);
    const token = loginRes.body.data.accessToken;

    const csv = [
      'date,category,qty,total',
      '2026-11-01,Electronics,10,250.00',
      '2026-11-02,Apparel,5,100.00'
    ].join('\n');

    const uploadRes = await request(app)
      .post('/api/v1/data-vault/files')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id)
      .field('domain', 'SALES')
      .attach('file', Buffer.from(csv, 'utf8'), {
        filename: 'november-sales.csv',
        contentType: 'text/csv'
      });
    assert.equal(uploadRes.status, 201);
    uploadedFile = uploadRes.body.data.file;
    const { importJob } = uploadRes.body.data;

    // Pull BullMQ job and run worker processor (or wait if live worker already claimed it)
    const queue = getIngestionQueue();
    const bullJob = await queue.getJob(importJob.id);
    assert.ok(bullJob);
    try {
      const workerSummary = await processIngestionJob(bullJob);
      assert.equal(workerSummary.successfulRows, 2);
    } catch (err) {
      if (err?.code !== '55P03' && !String(err?.message || '').includes('Security Violation')) {
        throw err;
      }
      // Live worker already claimed/processed the job; wait briefly for completion
      for (let i = 0; i < 20; i++) {
        const rows = await superPrisma.$queryRaw`
          SELECT status::text AS status FROM "public"."import_jobs" WHERE id = ${importJob.id}::uuid
        `;
        if (rows[0]?.status === 'COMPLETED') break;
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    await bullJob.remove().catch(() => {});

    // 1. Summary KPIs
    const summaryRes = await request(app)
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id);
    assert.equal(summaryRes.status, 200);
    const summary = summaryRes.body.data;
    assert.equal(summary.overview.totalFiles, 1);
    assert.equal(summary.overview.completedJobs, 1);
    assert.equal(summary.overview.totalRecords, 2);
    assert.equal(summary.byDomain[0].domain, 'SALES');
    assert.equal(summary.byDomain[0].totalQuantity, 15);
    assert.equal(summary.byDomain[0].totalAmount, 350);
    assert.equal(summary.topCategories[0].category, 'Electronics');

    // 2. Normalized Records
    const recordsRes = await request(app)
      .get('/api/v1/analytics/records?domain=SALES&limit=10')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id);
    assert.equal(recordsRes.status, 200);
    assert.equal(recordsRes.body.data.total, 2);
    assert.equal(recordsRes.body.data.items.length, 2);

    // 3. Timeseries
    const tsRes = await request(app)
      .get('/api/v1/analytics/timeseries?domain=SALES')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id);
    assert.equal(tsRes.status, 200);
    assert.equal(tsRes.body.data.length, 2);
    assert.equal(tsRes.body.data[0].date, '2026-11-01');
    assert.equal(tsRes.body.data[0].totalAmount, 250);

    // 4. Cross-workspace RLS isolation (ws2 must see 0 analytics data)
    const ws2Summary = await request(app)
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws2.id);
    assert.equal(ws2Summary.status, 200);
    assert.equal(ws2Summary.body.data.overview.totalRecords, 0);
  });

  it('returns live branch sales and low-stock items in summary.commerce under RLS', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });
    assert.equal(loginRes.status, 200);
    const token = loginRes.body.data.accessToken;

    const suffix = Date.now() % 100000;
    const branchA = await superPrisma.branch.create({
      data: { organizationId: org.id, name: 'Riyadh Flagship', code: `RUH-${suffix}`, status: 'ACTIVE' }
    });
    const branchB = await superPrisma.branch.create({
      data: { organizationId: org.id, name: 'Jeddah Hub', code: `JED-${suffix}`, status: 'ACTIVE' }
    });

    const [prodLow] = await superPrisma.$queryRaw`
      INSERT INTO "public"."products" (workspace_id, sku, name, unit_price)
      VALUES (${ws1.id}::uuid, ${`SKU-LOW-${suffix}`}, 'Running Shoes', 120.00)
      RETURNING id
    `;
    const [prodOk] = await superPrisma.$queryRaw`
      INSERT INTO "public"."products" (workspace_id, sku, name, unit_price)
      VALUES (${ws1.id}::uuid, ${`SKU-OK-${suffix}`}, 'Water Bottle', 25.00)
      RETURNING id
    `;

    await superPrisma.$executeRaw`
      INSERT INTO "public"."branch_inventory" (workspace_id, branch_id, product_id, quantity, reorder_level)
      VALUES
        (${ws1.id}::uuid, ${branchA.id}::uuid, ${prodLow.id}::uuid, 2, 5),
        (${ws1.id}::uuid, ${branchB.id}::uuid, ${prodLow.id}::uuid, 4, 4),
        (${ws1.id}::uuid, ${branchA.id}::uuid, ${prodOk.id}::uuid, 20, 5)
    `;

    await superPrisma.$executeRaw`
      INSERT INTO "public"."sales_orders" (workspace_id, branch_id, product_id, quantity, unit_price, total_amount)
      VALUES
        (${ws1.id}::uuid, ${branchA.id}::uuid, ${prodLow.id}::uuid, 3, 120.00, 360.00),
        (${ws1.id}::uuid, ${branchB.id}::uuid, ${prodOk.id}::uuid, 4, 25.00, 100.00),
        (${ws1.id}::uuid, ${branchB.id}::uuid, ${prodLow.id}::uuid, 1, 120.00, 120.00)
    `;

    const ws1Res = await request(app)
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id);
    assert.equal(ws1Res.status, 200);

    const { commerce } = ws1Res.body.data;
    assert.ok(commerce);
    assert.equal(commerce.salesOrdersCount, 3);
    assert.equal(commerce.liveSalesAmount, 580);
    assert.equal(commerce.liveSalesQuantity, 8);

    assert.equal(commerce.salesByBranch.length, 2);
    assert.equal(commerce.salesByBranch[0].branchId, branchA.id);
    assert.equal(commerce.salesByBranch[0].branchName, 'Riyadh Flagship');
    assert.equal(commerce.salesByBranch[0].branchCode, branchA.code);
    assert.equal(commerce.salesByBranch[0].orderCount, 1);
    assert.equal(commerce.salesByBranch[0].totalQuantity, 3);
    assert.equal(commerce.salesByBranch[0].totalAmount, 360);

    assert.equal(commerce.salesByBranch[1].branchId, branchB.id);
    assert.equal(commerce.salesByBranch[1].orderCount, 2);
    assert.equal(commerce.salesByBranch[1].totalQuantity, 5);
    assert.equal(commerce.salesByBranch[1].totalAmount, 220);

    assert.equal(commerce.lowStockItems.length, 2);
    assert.equal(commerce.lowStockItems[0].branchId, branchA.id);
    assert.equal(commerce.lowStockItems[0].productId, prodLow.id);
    assert.equal(commerce.lowStockItems[0].productName, 'Running Shoes');
    assert.equal(commerce.lowStockItems[0].quantity, 2);
    assert.equal(commerce.lowStockItems[0].reorderLevel, 5);

    assert.equal(commerce.lowStockItems[1].branchId, branchB.id);
    assert.equal(commerce.lowStockItems[1].quantity, 4);
    assert.equal(commerce.lowStockItems[1].reorderLevel, 4);

    // Cross-workspace RLS isolation for commerce summary
    const ws2Res = await request(app)
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws2.id);
    assert.equal(ws2Res.status, 200);
    assert.equal(ws2Res.body.data.commerce.salesOrdersCount, 0);
    assert.equal(ws2Res.body.data.commerce.liveSalesAmount, 0);
    assert.equal(ws2Res.body.data.commerce.liveSalesQuantity, 0);
    assert.deepEqual(ws2Res.body.data.commerce.salesByBranch, []);
    assert.deepEqual(ws2Res.body.data.commerce.lowStockItems, []);
  });
});
