import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

const DEMO_EMAIL = 'admin@northactive.internal';
const DEMO_PASS = 'Northactive!2026';

describe('Billing & Subscription Plans API (/api/v1/billing)', () => {
  const app = createApp();
  let token;
  let orgId;
  let workspaceId;

  before(async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: DEMO_EMAIL, password: DEMO_PASS });
    assert.equal(loginRes.status, 200);
    token = loginRes.body.data.accessToken;
    orgId = loginRes.body.data.organizations[0].id;

    const wsRes = await request(app)
      .get('/api/v1/workspaces')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId);
    assert.equal(wsRes.status, 200);
    workspaceId = wsRes.body.data[0].id;
  });

  it('lists all 4 plans (FREE, STARTER, PROFESSIONAL, ENTERPRISE)', async () => {
    const res = await request(app).get('/api/v1/billing/plans');
    assert.equal(res.status, 200);
    const codes = res.body.data.map((p) => p.code);
    assert.ok(codes.includes('FREE'));
    assert.ok(codes.includes('STARTER'));
    assert.ok(codes.includes('PROFESSIONAL'));
    assert.ok(codes.includes('ENTERPRISE'));
  });

  it('returns workspace subscription and live usage metrics', async () => {
    const res = await request(app)
      .get('/api/v1/billing/subscription')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .set('X-Workspace-Id', workspaceId);
    assert.equal(res.status, 200);
    assert.ok(res.body.data.subscription);
    assert.ok(res.body.data.subscription.plan);
    assert.equal(typeof res.body.data.usage.branches, 'number');
    assert.equal(typeof res.body.data.usage.users, 'number');
    assert.equal(typeof res.body.data.usage.monthlyImportRows, 'number');
  });

  it('switches plan via sandbox checkout and restores PROFESSIONAL', async () => {
    const upgradeRes = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .set('X-Workspace-Id', workspaceId)
      .send({ planCode: 'ENTERPRISE', billingInterval: 'ANNUAL' });
    assert.equal(upgradeRes.status, 200);
    assert.equal(upgradeRes.body.data.checkoutMode, 'sandbox');
    assert.equal(upgradeRes.body.data.subscription.plan.code, 'ENTERPRISE');
    assert.equal(upgradeRes.body.data.subscription.billingInterval, 'ANNUAL');

    const restoreRes = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', orgId)
      .set('X-Workspace-Id', workspaceId)
      .send({ planCode: 'PROFESSIONAL', billingInterval: 'MONTHLY' });
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.body.data.subscription.plan.code, 'PROFESSIONAL');
  });
});
