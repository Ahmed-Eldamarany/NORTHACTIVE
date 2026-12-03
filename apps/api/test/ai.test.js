import crypto from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { getAppPrismaClient, getPrismaClient } from '../src/config/database.js';
import { hashPassword } from '../src/modules/auth/password.js';

const SUPER_DB_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/northactive_dev?schema=public';

describe('AI Assistant API (/api/v1/ai/query)', () => {
  const app = createApp();
  let superPrisma;

  let org, ws1, ws2, user, member;
  const email = `ai-test-${Date.now()}@northactive.test`;
  const password = 'AiPassword!2026';

  before(async () => {
    superPrisma = new PrismaClient({ datasources: { db: { url: SUPER_DB_URL } } });
    const roleAdmin = await superPrisma.role.findFirstOrThrow({
      where: { slug: 'admin', isSystem: true }
    });

    org = await superPrisma.organization.create({
      data: { name: 'AI Test Org', slug: `ai-org-${Date.now()}` }
    });
    ws1 = await superPrisma.workspace.create({
      data: { organizationId: org.id, name: 'AI WS 1', slug: 'ai-ws-1', isDefault: true }
    });
    ws2 = await superPrisma.workspace.create({
      data: { organizationId: org.id, name: 'AI WS 2', slug: 'ai-ws-2', isDefault: false }
    });
    user = await superPrisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(password),
        firstName: 'AI',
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

    // Seed an ingested file + job + normalized records in ws1
    const fileId = crypto.randomUUID();
    const jobId = crypto.randomUUID();
    await superPrisma.$executeRaw`
      INSERT INTO "public"."file_records"
        (id, workspace_id, original_filename, storage_key, bucket, mime_type, size_bytes, checksum_sha256, status, updated_at)
      VALUES
        (${fileId}::uuid, ${ws1.id}::uuid, 'sales.csv', ${`ai/${fileId}/sales.csv`}, 'northactive-data-vault', 'text/csv', 120, ${'a'.repeat(64)}, 'STORED', CURRENT_TIMESTAMP)
    `;
    await superPrisma.$executeRaw`
      INSERT INTO "public"."import_jobs"
        (id, workspace_id, file_record_id, domain, status, total_rows, processed_rows, successful_rows, failed_rows, updated_at)
      VALUES
        (${jobId}::uuid, ${ws1.id}::uuid, ${fileId}::uuid, 'SALES', 'COMPLETED', 2, 2, 2, 0, CURRENT_TIMESTAMP)
    `;
    await superPrisma.$executeRaw`
      INSERT INTO "public"."ingested_records"
        (workspace_id, import_job_id, file_record_id, domain, row_index, record_date, category, metric_quantity, metric_amount, payload)
      VALUES
        (${ws1.id}::uuid, ${jobId}::uuid, ${fileId}::uuid, 'SALES', 2, '2026-11-01', 'Electronics', 10, 800, '{}'::jsonb),
        (${ws1.id}::uuid, ${jobId}::uuid, ${fileId}::uuid, 'SALES', 3, '2026-11-02', 'Apparel', 5, 200, '{}'::jsonb)
    `;
  });

  after(async () => {
    try {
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
      await superPrisma?.$disconnect();
      await getAppPrismaClient().$disconnect();
      await getPrismaClient().$disconnect();
    }
  });

  it('answers Arabic and English BI questions grounded in RLS-scoped workspace data', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });
    assert.equal(loginRes.status, 200);
    const token = loginRes.body.data.accessToken;

    const arTopRes = await request(app)
      .post('/api/v1/ai/query')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id)
      .send({ question: 'إيه أفضل تصنيف من حيث الإيرادات؟' });
    assert.equal(arTopRes.status, 200);
    assert.ok(arTopRes.body.data.answer.includes('Electronics'));
    assert.ok(arTopRes.body.data.answer.includes('800'));

    const enSummaryRes = await request(app)
      .post('/api/v1/ai/query')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id)
      .send({ question: 'Give me a summary of workspace performance' });
    assert.equal(enSummaryRes.status, 200);
    assert.ok(enSummaryRes.body.data.answer.includes('1000'));

    // Cross-workspace RLS isolation: ws2 is empty and must NOT leak ws1's Electronics/1000
    const ws2Res = await request(app)
      .post('/api/v1/ai/query')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws2.id)
      .send({ question: 'إيه أفضل تصنيف؟' });
    assert.equal(ws2Res.status, 200);
    assert.equal(ws2Res.body.data.answer.includes('Electronics'), false);
    assert.equal(ws2Res.body.data.data.summary.overview.totalRecords, 0);
  });

  it('answers Arabic and English low-stock and branch sales queries from summary.commerce under RLS', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });
    assert.equal(loginRes.status, 200);
    const token = loginRes.body.data.accessToken;

    const suffix = Date.now() % 100000;
    const branchTop = await superPrisma.branch.create({
      data: { organizationId: org.id, name: 'Cairo Central', code: `CAI-${suffix}`, status: 'ACTIVE' }
    });
    const branchSecond = await superPrisma.branch.create({
      data: { organizationId: org.id, name: 'Alexandria Port', code: `ALX-${suffix}`, status: 'ACTIVE' }
    });

    const [prodLow] = await superPrisma.$queryRaw`
      INSERT INTO "public"."products" (workspace_id, sku, name, unit_price)
      VALUES (${ws1.id}::uuid, ${`AI-LOW-${suffix}`}, 'Smart Watch', 250.00)
      RETURNING id
    `;
    const [prodOk] = await superPrisma.$queryRaw`
      INSERT INTO "public"."products" (workspace_id, sku, name, unit_price)
      VALUES (${ws1.id}::uuid, ${`AI-OK-${suffix}`}, 'Charging Cable', 20.00)
      RETURNING id
    `;

    await superPrisma.$executeRaw`
      INSERT INTO "public"."branch_inventory" (workspace_id, branch_id, product_id, quantity, reorder_level)
      VALUES
        (${ws1.id}::uuid, ${branchTop.id}::uuid, ${prodLow.id}::uuid, 3, 10),
        (${ws1.id}::uuid, ${branchSecond.id}::uuid, ${prodOk.id}::uuid, 50, 10)
    `;

    await superPrisma.$executeRaw`
      INSERT INTO "public"."sales_orders" (workspace_id, branch_id, product_id, quantity, unit_price, total_amount)
      VALUES
        (${ws1.id}::uuid, ${branchTop.id}::uuid, ${prodLow.id}::uuid, 2, 250.00, 500.00),
        (${ws1.id}::uuid, ${branchSecond.id}::uuid, ${prodOk.id}::uuid, 5, 20.00, 100.00)
    `;

    // Arabic low-stock query
    const arStockRes = await request(app)
      .post('/api/v1/ai/query')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id)
      .send({ question: 'إيه المنتجات اللي قربت تخلص في المخزون؟' });
    assert.equal(arStockRes.status, 200);
    assert.ok(arStockRes.body.data.answer.includes('Smart Watch'));
    assert.ok(arStockRes.body.data.answer.includes('Cairo Central'));
    assert.ok(arStockRes.body.data.answer.includes('3'));

    // English low-stock query
    const enStockRes = await request(app)
      .post('/api/v1/ai/query')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id)
      .send({ question: 'Which items have low stock and need reorder?' });
    assert.equal(enStockRes.status, 200);
    assert.ok(enStockRes.body.data.answer.includes('Smart Watch'));
    assert.ok(enStockRes.body.data.answer.includes('Cairo Central'));
    assert.ok(enStockRes.body.data.answer.includes('3'));

    // Arabic branch sales query
    const arBranchRes = await request(app)
      .post('/api/v1/ai/query')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id)
      .send({ question: 'ما هو أعلى فرع في المبيعات؟' });
    assert.equal(arBranchRes.status, 200);
    assert.ok(arBranchRes.body.data.answer.includes('Cairo Central'));
    assert.ok(arBranchRes.body.data.answer.includes('500'));
    assert.ok(arBranchRes.body.data.answer.includes('600'));

    // English branch sales query
    const enBranchRes = await request(app)
      .post('/api/v1/ai/query')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id)
      .send({ question: 'Which branch has the highest sales?' });
    assert.equal(enBranchRes.status, 200);
    assert.ok(enBranchRes.body.data.answer.includes('Cairo Central'));
    assert.ok(enBranchRes.body.data.answer.includes('500'));
    assert.ok(enBranchRes.body.data.answer.includes('600'));

    // Cross-workspace RLS isolation: ws2 is empty and must NOT see ws1's commerce data
    const ws2StockRes = await request(app)
      .post('/api/v1/ai/query')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws2.id)
      .send({ question: 'Which items have low stock?' });
    assert.equal(ws2StockRes.status, 200);
    assert.equal(ws2StockRes.body.data.answer.includes('Smart Watch'), false);
    assert.equal(ws2StockRes.body.data.data.summary.commerce.lowStockItems.length, 0);

    // ws2 with ONLY commerce data (overview.totalRecords === 0) still answers commerce queries
    const [ws2Prod] = await superPrisma.$queryRaw`
      INSERT INTO "public"."products" (workspace_id, sku, name, unit_price)
      VALUES (${ws2.id}::uuid, ${`AI-WS2-${suffix}`}, 'Desk Lamp', 80.00)
      RETURNING id
    `;
    await superPrisma.$executeRaw`
      INSERT INTO "public"."branch_inventory" (workspace_id, branch_id, product_id, quantity, reorder_level)
      VALUES (${ws2.id}::uuid, ${branchSecond.id}::uuid, ${ws2Prod.id}::uuid, 1, 5)
    `;

    const ws2CommerceOnlyRes = await request(app)
      .post('/api/v1/ai/query')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws2.id)
      .send({ question: 'Check inventory low stock' });
    assert.equal(ws2CommerceOnlyRes.status, 200);
    assert.equal(ws2CommerceOnlyRes.body.data.data.summary.overview.totalRecords, 0);
    assert.ok(ws2CommerceOnlyRes.body.data.answer.includes('Desk Lamp'));
    assert.ok(ws2CommerceOnlyRes.body.data.answer.includes('Alexandria Port'));
    assert.ok(ws2CommerceOnlyRes.body.data.answer.includes('1'));
  });
});
