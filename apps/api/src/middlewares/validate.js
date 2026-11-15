import { ValidationError } from '@northactive/shared';

/**
 * Zod validation middleware factory
 * @param {object} schemas
 * @param {import('zod').ZodSchema} [schemas.body]
 * @param {import('zod').ZodSchema} [schemas.query]
 * @param {import('zod').ZodSchema} [schemas.params]
 */
export function validate(schemas = {}) {
  return (req, res, next) => {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      next();
    } catch (err) {
      if (err.name === 'ZodError') {
        const formattedDetails = err.errors.map((e) => ({
          path: e.path.join('.'),
          message: e.message,
          code: e.code
        }));
        return next(new ValidationError('Validation failed for incoming request', formattedDetails));
      }
      next(err);
    }
  };
}
