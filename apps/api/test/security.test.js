import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createRateLimiter } from '../src/middlewares/rate-limit.js';

describe('Security & Rate Limiting Tests', () => {
  describe('createRateLimiter', () => {
    it('sets rate limit headers and returns 429 when limit is exceeded', async () => {
      const app = express();
      app.use(
        createRateLimiter({
          windowMs: 1000,
          max: 2,
          keyGenerator: () => 'fixed-key'
        })
      );
      app.get('/ping', (_req, res) => res.json({ ok: true }));

      const res1 = await request(app).get('/ping');
      assert.equal(res1.status, 200);
      assert.equal(res1.headers['x-ratelimit-limit'], '2');
      assert.equal(res1.headers['x-ratelimit-remaining'], '1');
      assert.ok(Number(res1.headers['x-ratelimit-reset']) > 0);

      const res2 = await request(app).get('/ping');
      assert.equal(res2.status, 200);
      assert.equal(res2.headers['x-ratelimit-remaining'], '0');

      const res3 = await request(app).get('/ping');
      assert.equal(res3.status, 429);
      assert.equal(res3.headers['x-ratelimit-remaining'], '0');
      assert.deepEqual(res3.body, {
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests, please try again later.'
        }
      });
    });

    it('isolates counters by keyGenerator and resets after windowMs', async () => {
      const app = express();
      app.use(
        createRateLimiter({
          windowMs: 60,
          max: 1,
          keyGenerator: (req) => req.headers['x-client-id'] || 'default'
        })
      );
      app.get('/ping', (_req, res) => res.json({ ok: true }));

      const clientA1 = await request(app).get('/ping').set('x-client-id', 'client-a');
      assert.equal(clientA1.status, 200);

      const clientA2 = await request(app).get('/ping').set('x-client-id', 'client-a');
      assert.equal(clientA2.status, 429);

      // Different key is unaffected
      const clientB1 = await request(app).get('/ping').set('x-client-id', 'client-b');
      assert.equal(clientB1.status, 200);

      // Wait for window to expire
      await new Promise((resolve) => setTimeout(resolve, 80));

      const clientA3 = await request(app).get('/ping').set('x-client-id', 'client-a');
      assert.equal(clientA3.status, 200);
      assert.equal(clientA3.headers['x-ratelimit-remaining'], '0');
    });

    it('bypasses rate limiting when skip returns true', async () => {
      const app = express();
      app.use(
        createRateLimiter({
          windowMs: 1000,
          max: 1,
          skip: (req) => req.path === '/bypass'
        })
      );
      app.get('/bypass', (_req, res) => res.json({ ok: true }));

      const res1 = await request(app).get('/bypass');
      const res2 = await request(app).get('/bypass');
      assert.equal(res1.status, 200);
      assert.equal(res2.status, 200);
      assert.equal(res1.headers['x-ratelimit-limit'], undefined);
    });
  });

  describe('createApp() CORS & rate limit integration', () => {
    const app = createApp();

    it('applies CORS headers on /api/v1', async () => {
      const res = await request(app).get('/api/v1').set('Origin', 'https://app.northactive.test');
      assert.equal(res.status, 200);
      assert.equal(res.headers['access-control-allow-origin'], '*');
    });

    it('attaches general rate limit headers on /api/v1', async () => {
      const res = await request(app).get('/api/v1');
      assert.equal(res.status, 200);
      assert.equal(res.headers['x-ratelimit-limit'], '120');
      assert.ok(Number(res.headers['x-ratelimit-remaining']) < 120);
    });

    it('attaches stricter rate limit headers on /api/v1/auth', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({});
      assert.equal(res.headers['x-ratelimit-limit'], '30');
    });

    it('skips rate limiting on /health/live and /api/v1/health/live', async () => {
      const directHealth = await request(app).get('/health/live');
      assert.equal(directHealth.status, 200);
      assert.equal(directHealth.headers['x-ratelimit-limit'], undefined);

      const v1Health = await request(app).get('/api/v1/health/live');
      assert.equal(v1Health.status, 200);
      assert.equal(v1Health.headers['x-ratelimit-limit'], undefined);
    });
  });
});
