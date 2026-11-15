import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AppError, ValidationError, NotFoundError, paginationQuerySchema, uuidParamSchema } from '../src/index.js';

describe('Shared Package Unit Tests', () => {
  it('should instantiate AppError with proper defaults', () => {
    const err = new AppError('Something went wrong', 500, 'ERR_CODE');
    assert.equal(err.message, 'Something went wrong');
    assert.equal(err.statusCode, 500);
    assert.equal(err.code, 'ERR_CODE');
    assert.equal(err.isOperational, true);
  });

  it('should instantiate ValidationError with status 422', () => {
    const err = new ValidationError('Invalid payload', [{ field: 'name' }]);
    assert.equal(err.statusCode, 422);
    assert.equal(err.code, 'VALIDATION_ERROR');
    assert.deepEqual(err.details, [{ field: 'name' }]);
  });

  it('should instantiate NotFoundError with status 404', () => {
    const err = new NotFoundError('Item not found');
    assert.equal(err.statusCode, 404);
    assert.equal(err.code, 'NOT_FOUND');
  });

  it('should validate and parse pagination query defaults', () => {
    const parsed = paginationQuerySchema.parse({});
    assert.equal(parsed.page, 1);
    assert.equal(parsed.limit, 20);
  });

  it('should reject invalid UUID identifiers', () => {
    assert.throws(() => {
      uuidParamSchema.parse({ id: 'not-a-valid-uuid' });
    });
  });

  it('should accept valid UUID identifiers', () => {
    const validId = '123e4567-e89b-12d3-a456-426614174000';
    const parsed = uuidParamSchema.parse({ id: validId });
    assert.equal(parsed.id, validId);
  });
});
