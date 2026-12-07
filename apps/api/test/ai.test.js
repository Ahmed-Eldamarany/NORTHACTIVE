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
    process.env.GEMINI_API_KEY = '';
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
          await superPrisma.$executeRaw`DELETE FROM "public"."ai_chat_messages" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
          await superPrisma.$executeRaw`DELETE FROM "public"."workspace_ai_profiles" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
          await superPrisma.$executeRaw`DELETE FROM "public"."branch_transfers" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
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
      data: { organizationId: org.id, name: 'Cairo Central', code: `CAI-${suffix}`, city: 'Cairo', status: 'ACTIVE' }
    });
    const branchSecond = await superPrisma.branch.create({
      data: { organizationId: org.id, name: 'Alexandria Port', code: `ALX-${suffix}`, city: 'Alexandria', status: 'ACTIVE' }
    });
    const branchInactive = await superPrisma.branch.create({
      data: { organizationId: org.id, name: 'Dammam Depot', code: `DMM-${suffix}`, city: 'Dammam', status: 'INACTIVE' }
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

    await superPrisma.$executeRaw`
      INSERT INTO "public"."branch_transfers" (workspace_id, from_branch_id, to_branch_id, product_id, quantity, status)
      VALUES (${ws1.id}::uuid, ${branchSecond.id}::uuid, ${branchTop.id}::uuid, ${prodOk.id}::uuid, 5, 'PENDING')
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

    // Suppress unused variable warning while keeping branchInactive seeded for active-only tests
    assert.ok(branchInactive.id);
  });

  it('handles Arabic normalization, English typos, intent disambiguation, and multi-domain queries', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });
    assert.equal(loginRes.status, 200);
    const token = loginRes.body.data.accessToken;

    const ask = (question, pageContext) =>
      request(app)
        .post('/api/v1/ai/query')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Organization-Id', org.id)
        .set('X-Workspace-Id', ws1.id)
        .send(pageContext ? { question, pageContext } : { question });

    // 1. Arabic normalization: آداء الفروع -> Performance Analysis (not top branch sales)
    const perfRes = await ask('آداء الفروع');
    assert.equal(perfRes.status, 200);
    assert.ok(perfRes.body.data.answer.includes('تحليل الأداء') || perfRes.body.data.answer.includes('القرارات'));

    // 2. Arabic diacritics & hamza: أَسوأ يوم -> Worst day (leads with 2026-11-02 = 200)
    const worstDayRes = await ask('ما هو أَسوأ يوم في المبيعات؟');
    assert.equal(worstDayRes.status, 200);
    assert.ok(worstDayRes.body.data.answer.startsWith('أسوأ (أقل) يوم'));
    assert.ok(worstDayRes.body.data.answer.includes('2026-11-02'));

    // 3. Alef maksura (ى -> ي) & Teh marbuta (ة -> ه) in time ranges: النص التانى من السنه
    const h2Res = await ask('مبيعات النص التانى من السنه');
    assert.equal(h2Res.status, 200);
    assert.ok(h2Res.body.data.answer.includes('النصف الثاني'));

    // 4. English typo tolerance: compaer branches & low stok items
    const typoCompareRes = await ask('compaer branches');
    assert.equal(typoCompareRes.status, 200);
    assert.ok(typoCompareRes.body.data.answer.includes('Branch Comparison'));
    assert.ok(typoCompareRes.body.data.answer.includes('Cairo Central'));

    const typoStockRes = await ask('low stok items');
    assert.equal(typoStockRes.status, 200);
    assert.ok(typoStockRes.body.data.answer.includes('Smart Watch'));

    // 5. Active-only branch count excludes INACTIVE Dammam Depot
    const activeBranchesRes = await ask('كم عدد الفروع النشطة؟');
    assert.equal(activeBranchesRes.status, 200);
    assert.ok(activeBranchesRes.body.data.answer.includes('2'));
    assert.equal(activeBranchesRes.body.data.answer.includes('Dammam Depot'), false);

    // 6. Staff in a specific branch (not hijacked by branch directory)
    const branchStaffRes = await ask('كم موظف في فرع القاهرة؟');
    assert.equal(branchStaffRes.status, 200);
    assert.ok(branchStaffRes.body.data.answer.includes('Cairo Central'));
    assert.ok(branchStaffRes.body.data.answer.includes('طاقم فرع'));

    // 7. Filtered branch comparison (Cairo & Alexandria only, excluding Dammam)
    const filteredCompareRes = await ask('قارن بين فرع القاهرة وفرع الاسكندريه');
    assert.equal(filteredCompareRes.status, 200);
    assert.ok(filteredCompareRes.body.data.answer.includes('Cairo Central'));
    assert.ok(filteredCompareRes.body.data.answer.includes('Alexandria Port'));
    assert.equal(filteredCompareRes.body.data.answer.includes('Dammam Depot'), false);

    // 8. Unknown branch does not fall through to top branch sales
    const unknownBranchRes = await ask('أين يقع فرع الخبر؟');
    assert.equal(unknownBranchRes.status, 200);
    assert.ok(unknownBranchRes.body.data.answer.includes('لا يوجد فرع'));

    // 9. Product catalog & price lookup
    const productsRes = await ask('إيه المنتجات اللي عندنا وأسعارها؟');
    assert.equal(productsRes.status, 200);
    assert.ok(productsRes.body.data.answer.includes('Smart Watch'));
    assert.ok(productsRes.body.data.answer.includes('250'));

    const singleProdRes = await ask('كم سعر Smart Watch؟');
    assert.equal(singleProdRes.status, 200);
    assert.ok(singleProdRes.body.data.answer.includes('Smart Watch'));
    assert.ok(singleProdRes.body.data.answer.includes('250'));

    // 10. Transfers & Orders count
    const transfersRes = await ask('تحويلات المخزون بين الفروع');
    assert.equal(transfersRes.status, 200);
    assert.ok(transfersRes.body.data.answer.includes('Charging Cable'));
    assert.ok(transfersRes.body.data.answer.includes('PENDING'));

    const ordersRes = await ask('كم عدد طلبات البيع؟');
    assert.equal(ordersRes.status, 200);
    assert.ok(ordersRes.body.data.answer.includes('2'));
    assert.ok(ordersRes.body.data.answer.includes('600'));

    // 11. Sheet aggregation & PDF listing
    const sheetAggRes = await ask('كم إجمالي مبيعات Apparel في الشيت؟');
    assert.equal(sheetAggRes.status, 200);
    assert.ok(sheetAggRes.body.data.answer.includes('Apparel'));
    assert.ok(sheetAggRes.body.data.answer.includes('200'));

    const pdfCheckRes = await ask('هل يوجد ملفات PDF؟');
    assert.equal(pdfCheckRes.status, 200);
    assert.ok(pdfCheckRes.body.data.answer.includes('0'));

    // 12. Honest customer reporting (must NOT report Electronics/Apparel as customers)
    const custRes = await ask('كم عدد العملاء المسجلين؟');
    assert.equal(custRes.status, 200);
    assert.ok(custRes.body.data.answer.includes('0 عملاء') || custRes.body.data.answer.includes('لا يوجد جدول عملاء'));

    // 13. extractLearnedFact must NOT save questions without '?'
    const notLearnedRes = await ask('احنا بنبيع ايه');
    assert.equal(notLearnedRes.status, 200);
    assert.equal(notLearnedRes.body.data.learnedNote, null);

    // 14. OR / Simplex / Shadow Prices without pageContext
    const orArRes = await ask('ما هو تحليل الحساسية وأسعار الظل؟');
    assert.equal(orArRes.status, 200);
    assert.ok(orArRes.body.data.answer.includes('Simplex') || orArRes.body.data.answer.includes('أسعار الظل'));

    // 15. AnalyticsDecisionChat pageContext questions (both EN & AR)
    const pageContext = {
      view: 'graphs',
      domain: 'SALES',
      totalValue: 1000,
      totalRecords: 2,
      topCategory: 'Electronics',
      topCategoryAmount: 800
    };
    const screenWhyRes = await ask('Why is this category the highest?', pageContext);
    assert.equal(screenWhyRes.status, 200);
    assert.equal(screenWhyRes.body.data.mode, 'screen-context');
    assert.ok(screenWhyRes.body.data.answer.includes('Electronics'));
    assert.ok(screenWhyRes.body.data.answer.includes('80%'));

    const screenPeriodRes = await ask('Which period should I focus on?', pageContext);
    assert.equal(screenPeriodRes.status, 200);
    assert.equal(screenPeriodRes.body.data.mode, 'screen-context');
    assert.ok(screenPeriodRes.body.data.answer.includes('2026-11-01'));

    // 16. Chat history returns newest messages & follow-up resolves most recent branch
    await ask('إيه أخبار فرع القاهرة؟');
    await ask('إيه أخبار فرع الاسكندريه؟');
    const followUpRes = await ask('مخزونه إيه؟');
    assert.equal(followUpRes.status, 200);
    assert.ok(followUpRes.body.data.answer.includes('Alexandria Port'));

    // 17. General "ايه اخبار المبيعات الشهر ده؟" must NOT be hijacked by previous branch
    const thisMonthSalesRes = await ask('ايه اخبار المبيعات الشهر ده؟');
    assert.equal(thisMonthSalesRes.status, 200);
    assert.ok(thisMonthSalesRes.body.data.answer.includes('هذا الشهر'));
    assert.equal(thisMonthSalesRes.body.data.answer.includes('تقرير فرع'), false);

    // 18. Expanded time ranges: الاسبوع اللي فات
    const lastWeekRes = await ask('كام مبيعاتنا في الاسبوع اللي فات؟');
    assert.equal(lastWeekRes.status, 200);
    assert.ok(lastWeekRes.body.data.answer.includes('الأسبوع الماضي'));

    // 19. Profit, margin & expenses intent
    const profitRes = await ask('صافي الربح كام؟');
    assert.equal(profitRes.status, 200);
    assert.ok(profitRes.body.data.answer.includes('1,600') || profitRes.body.data.answer.includes('1600'));
    assert.ok(profitRes.body.data.answer.includes('المصاريف'));

    const expensesRes = await ask('احنا بنكسب ولا بنخسر؟');
    assert.equal(expensesRes.status, 200);
    assert.ok(expensesRes.body.data.answer.includes('المصاريف') || expensesRes.body.data.answer.includes('الإيرادات'));

    // 20. Growth advice & branch diagnosis
    const growthRes = await ask('ازاي ازود المبيعات؟');
    assert.equal(growthRes.status, 200);
    assert.ok(growthRes.body.data.answer.includes('Smart Watch') || growthRes.body.data.answer.includes('Dammam Depot'));

    const diagRes = await ask('ليه المبيعات قليلة في الدمام؟');
    assert.equal(diagRes.status, 200);
    assert.ok(diagRes.body.data.answer.includes('Dammam Depot'));
    assert.ok(diagRes.body.data.answer.includes('INACTIVE'));

    const ctxRes = await request(app)
      .get('/api/v1/ai/context')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', ws1.id);
    assert.equal(ctxRes.status, 200);
    const history = ctxRes.body.data.chatHistory;
    assert.ok(history.length <= 30);
    assert.equal(history[history.length - 2].content, 'ليه المبيعات قليلة في الدمام؟');
  });
});
