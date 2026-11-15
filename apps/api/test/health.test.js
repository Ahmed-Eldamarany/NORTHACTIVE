import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('API Foundation & Health Tests', () => {
  const app = createApp();

  it('GET /health/live returns 200 and liveness status', async () => {
    const res = await request(app).get('/health/live');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.service, 'NORTHACTIVE');
    assert.ok(typeof res.body.uptimeSeconds === 'number');
    assert.ok(res.headers['x-request-id']);
  });

  it('GET /api/v1/health/live returns 200 via versioned router', async () => {
    const res = await request(app).get('/api/v1/health/live');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
  });

  it('GET /health/ready responds with readiness status structure', async () => {
    const res = await request(app).get('/health/ready');
    // When DB is unreachable, status is 503 degraded; when connected, 200 ok
    assert.ok([200, 503].includes(res.status));
    assert.ok(['ok', 'degraded'].includes(res.body.status));
    assert.ok(res.body.components?.database);
  });

  it('GET /api/v1 returns 200 with API version metadata', async () => {
    const res = await request(app).get('/api/v1');
    assert.equal(res.status, 200);
    assert.equal(res.body.version, 'v1');
    assert.equal(res.body.status, 'operational');
  });

  it('Propagates incoming X-Request-Id header', async () => {
    const customId = 'custom-request-id-12345';
    const res = await request(app).get('/health/live').set('X-Request-Id', customId);
    assert.equal(res.headers['x-request-id'], customId);
  });

  it('Returns 404 with standardized error format for unknown routes', async () => {
    const res = await request(app).get('/unknown-endpoint-404');
    assert.equal(res.status, 404);
    assert.equal(res.body.status, 'error');
    assert.equal(res.body.error.code, 'NOT_FOUND');
    assert.ok(res.body.requestId);
  });
});
