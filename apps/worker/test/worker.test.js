import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { QUEUES } from '../src/queues/index.js';
import { env } from '../src/config/env.js';

describe('Worker Unit Tests', () => {
  it('should define system queue', () => {
    assert.equal(QUEUES.SYSTEM, 'system-queue');
  });

  it('should load environment configuration defaults', () => {
    assert.ok(env.NODE_ENV);
    assert.ok(env.REDIS_URL);
  });
});
