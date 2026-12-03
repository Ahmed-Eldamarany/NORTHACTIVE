import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { getAppPrismaClient, getPrismaClient } from '../src/config/database.js';
import { hashPassword } from '../src/modules/auth/password.js';

const SUPER_DB_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/northactive_dev?schema=public';

function signPayload(secret, payload) {
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const hex = crypto.createHmac('sha256', secret).update(Buffer.from(raw, 'utf8')).digest('hex');
  return `sha256=${hex}`;
}

describe('Connect Webhooks API (/api/v1/connect)', () => {
  const app = createApp();
  let superPrisma;
  let org, ws1, ws2, adminUser, adminMember, branchA;
  const adminEmail = `connect-admin-${Date.now()}@northactive.test`;
  const password = 'ConnectPassword!2026';

  let adminToken;
  let connectionId;
  let signingSecret;
  let ingestPath;
  let replayEventId;

  before(async () => {
    superPrisma = new PrismaClient({ datasources: { db: { url: SUPER_DB_URL } } });
    const roleAdmin = await superPrisma.role.findFirstOrThrow({
      where: { slug: 'admin', isSystem: true }
    });

    org = await superPrisma.organization.create({
      data: { name: 'Connect Test Org', slug: `con-org-${Date.now()}` }
    });
    ws1 = await superPrisma.workspace.create({
      data: { organizationId: org.id, name: 'Connect WS1', slug: 'connect-ws1', isDefault: true }
    });
    ws2 = await superPrisma.workspace.create({
      data: { organizationId: org.id, name: 'Connect WS2', slug: 'connect-ws2', isDefault: false }
    });

    const hash = await hashPassword(password);
    adminUser = await superPrisma.user.create({
      data: { email: adminEmail, passwordHash: hash, firstName: 'Connect', lastName: 'Admin', status: 'ACTIVE' }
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
      data: { organizationId: org.id, name: 'Riyadh Store', code: `CON-${Date.now() % 10000}`, status: 'ACTIVE' }
    });

    const loginRes = await request(app).post('/api/v1/auth/login').send({ email: adminEmail, password });
    assert.equal(loginRes.status, 200);
    adminToken = loginRes.body.data.accessToken;
  });

  after(async () => {
    try {
      const wsIds = [ws1?.id, ws2?.id].filter(Boolean);
      if (wsIds.length) {
        await superPrisma.$executeRaw`DELETE FROM "public"."webhook_events" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."webhook_connections" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
        await superPrisma.$executeRaw`DELETE FROM "public"."sales_orders" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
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
    return agent[method](`/api/v1/connect${path}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', workspaceId);
  }

  function commerceReq(method, path, workspaceId = ws1.id) {
    const agent = request(app);
    return agent[method](`/api/v1/commerce${path}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id)
      .set('X-Workspace-Id', workspaceId);
  }

  it('requires X-Workspace-Id header on authenticated connect routes', async () => {
    const res = await request(app)
      .get('/api/v1/connect/connections')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', org.id);
    assert.equal(res.status, 400);
  });

  it('creates, lists (masked secret), and toggles a webhook connection', async () => {
    const createRes = await wsReq('post', '/connections').send({
      name: 'Shopify KSA',
      provider: 'shopify',
      targetBranchId: branchA.id
    });
    assert.equal(createRes.status, 201);
    const created = createRes.body.data;
    assert.equal(created.name, 'Shopify KSA');
    assert.equal(created.provider, 'shopify');
    assert.equal(created.targetBranchId, branchA.id);
    assert.equal(created.isActive, true);
    assert.ok(created.webhook_token.startsWith('na_wh_'));
    assert.ok(created.signing_secret.startsWith('whsec_'));
    assert.equal(created.ingest_path, `/api/v1/connect/ingest/${created.webhook_token}`);

    connectionId = created.id;
    signingSecret = created.signing_secret;
    ingestPath = created.ingest_path;

    const listRes = await wsReq('get', '/connections');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.length, 1);
    assert.equal(listRes.body.data[0].signing_secret, `****${signingSecret.slice(-4)}`);

    // Pause connection
    const pauseRes = await wsReq('patch', `/connections/${connectionId}`).send({
      isActive: false,
      name: 'Shopify KSA Main'
    });
    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.body.data.isActive, false);
    assert.equal(pauseRes.body.data.name, 'Shopify KSA Main');

    // Ingest while paused returns 403
    const pausedPayload = { eventType: 'ping' };
    const pausedIngest = await request(app)
      .post(ingestPath)
      .set('x-northactive-signature', signPayload(signingSecret, pausedPayload))
      .send(pausedPayload);
    assert.equal(pausedIngest.status, 403);

    // Resume connection
    const resumeRes = await wsReq('patch', `/connections/${connectionId}`).send({ isActive: true });
    assert.equal(resumeRes.status, 200);
    assert.equal(resumeRes.body.data.isActive, true);
  });

  it('returns 404 for unknown token and 401 for missing/invalid HMAC signature', async () => {
    const notFound = await request(app)
      .post('/api/v1/connect/ingest/na_wh_does_not_exist_12345')
      .send({ eventType: 'ping' });
    assert.equal(notFound.status, 404);

    const missingSig = await request(app).post(ingestPath).send({ eventType: 'ping' });
    assert.equal(missingSig.status, 401);

    const badSig = await request(app)
      .post(ingestPath)
      .set('x-northactive-signature', 'sha256=deadbeefdeadbeefdeadbeefdeadbeef')
      .send({ eventType: 'ping' });
    assert.equal(badSig.status, 401);
  });

  it('processes signed order.created webhook, creates sales_orders row, and deducts inventory', async () => {
    const prodRes = await commerceReq('post', '/products').send({
      sku: 'SKU-WH-100',
      name: 'Pour Over Kettle',
      unitPrice: 200
    });
    assert.equal(prodRes.status, 201);

    const invRes = await commerceReq('post', '/inventory').send({
      branchId: branchA.id,
      productId: prodRes.body.data.id,
      quantity: 10,
      reorderLevel: 2
    });
    assert.equal(invRes.status, 200);

    const orderPayload = {
      eventType: 'order.created',
      sku: 'SKU-WH-100',
      quantity: 3
    };
    const rawBody = JSON.stringify(orderPayload);
    const sig = signPayload(signingSecret, rawBody);

    const ingestRes = await request(app)
      .post(ingestPath)
      .set('Content-Type', 'application/json')
      .set('x-northactive-signature', sig)
      .set('x-event-id', 'evt-order-100')
      .send(rawBody);

    assert.equal(ingestRes.status, 200);
    assert.equal(ingestRes.body.data.duplicate, false);
    assert.equal(ingestRes.body.data.event.status, 'processed');
    assert.equal(ingestRes.body.data.event.signatureValid, true);
    assert.equal(ingestRes.body.data.event.resultSummary.action, 'sales_order.created');
    assert.equal(ingestRes.body.data.event.resultSummary.totalAmount, 600);
    assert.equal(ingestRes.body.data.event.resultSummary.inventoryDeducted, true);

    const salesRes = await commerceReq('get', '/sales');
    assert.equal(salesRes.status, 200);
    assert.equal(salesRes.body.data.length, 1);
    assert.equal(salesRes.body.data[0].quantity, 3);
    assert.equal(salesRes.body.data[0].totalAmount, 600);

    const invAfter = await commerceReq('get', '/inventory');
    assert.equal(invAfter.body.data[0].quantity, 7);
  });

  it('enforces idempotency for duplicate external event IDs', async () => {
    const orderPayload = {
      eventType: 'order.created',
      sku: 'SKU-WH-100',
      quantity: 3
    };
    const rawBody = JSON.stringify(orderPayload);

    const dupRes = await request(app)
      .post(ingestPath)
      .set('Content-Type', 'application/json')
      .set('x-northactive-signature', signPayload(signingSecret, rawBody))
      .set('x-event-id', 'evt-order-100')
      .send(rawBody);

    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.body.data.duplicate, true);

    // Still only 1 sale and inventory unchanged
    const salesRes = await commerceReq('get', '/sales');
    assert.equal(salesRes.body.data.length, 1);
    const invAfter = await commerceReq('get', '/inventory');
    assert.equal(invAfter.body.data[0].quantity, 7);
  });

  it('lists events and supports replaying an ignored event after product creation', async () => {
    const missingSkuPayload = {
      eventType: 'order.created',
      sku: 'SKU-LATE-200',
      quantity: 2
    };
    const rawBody = JSON.stringify(missingSkuPayload);

    const firstIngest = await request(app)
      .post(ingestPath)
      .set('Content-Type', 'application/json')
      .set('x-northactive-signature', signPayload(signingSecret, rawBody))
      .set('x-event-id', 'evt-replay-200')
      .send(rawBody);

    assert.equal(firstIngest.status, 200);
    assert.equal(firstIngest.body.data.event.status, 'ignored');
    replayEventId = firstIngest.body.data.event.id;

    // Now create the missing SKU
    const lateProd = await commerceReq('post', '/products').send({
      sku: 'SKU-LATE-200',
      name: 'Grinder Pro',
      unitPrice: 150
    });
    assert.equal(lateProd.status, 201);

    // Replay the event
    const replayRes = await wsReq('post', `/events/${replayEventId}/replay`);
    assert.equal(replayRes.status, 200);
    assert.equal(replayRes.body.data.status, 'processed');
    assert.equal(replayRes.body.data.resultSummary.action, 'sales_order.created');
    assert.equal(replayRes.body.data.resultSummary.totalAmount, 300);

    const eventsRes = await wsReq('get', '/events');
    assert.equal(eventsRes.status, 200);
    assert.equal(eventsRes.body.data.length, 2);
  });

  it('enforces workspace RLS isolation and deletes connection', async () => {
    const ws2Conns = await wsReq('get', '/connections', ws2.id);
    assert.equal(ws2Conns.status, 200);
    assert.equal(ws2Conns.body.data.length, 0);

    const ws2Events = await wsReq('get', '/events', ws2.id);
    assert.equal(ws2Events.status, 200);
    assert.equal(ws2Events.body.data.length, 0);

    const crossDelete = await wsReq('delete', `/connections/${connectionId}`, ws2.id);
    assert.equal(crossDelete.status, 404);

    const delRes = await wsReq('delete', `/connections/${connectionId}`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.data.deleted, true);
  });
});
