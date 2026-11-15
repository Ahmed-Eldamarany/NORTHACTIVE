import { NotFoundError } from '@northactive/shared';

/**
 * 404 Not Found Middleware
 */
export function notFoundHandler(req, _res, next) {
  next(new NotFoundError(`Resource not found: ${req.method} ${req.originalUrl}`));
}
