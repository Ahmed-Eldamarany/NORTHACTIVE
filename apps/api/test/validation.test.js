import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import express from 'express';
import { z } from 'zod';
import { validate } from '../src/middlewares/validate.js';
import { errorHandler } from '../src/middlewares/error-handler.js';
import { requestIdMiddleware } from '../src/middlewares/request-id.js';

describe('Validation Middleware Tests', () => {
  const app = express();
  app.use(express.json());
  app.use(requestIdMiddleware);

  const sampleSchema = {
    body: z.object({
      name: z.string().min(3),
      count: z.number().int().positive()
    }),
    query: z.object({
      filter: z.string().optional()
    })
  };

  app.post('/test-validate', validate(sampleSchema), (req, res) => {
    res.json({ success: true, data: req.body });
  });

  app.use(errorHandler);

  it('passes validation when payload meets schema', async () => {
    const res = await request(app).post('/test-validate').send({ name: 'Acme Corp', count: 10 });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.name, 'Acme Corp');
  });

  it('fails with 422 and structured details when payload violates schema', async () => {
    const res = await request(app).post('/test-validate').send({ name: 'A', count: -5 });

    assert.equal(res.status, 422);
    assert.equal(res.body.status, 'error');
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(res.body.error.details));
    assert.equal(res.body.error.details.length, 2);
  });
});
