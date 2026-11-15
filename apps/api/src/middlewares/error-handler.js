import { AppError, HTTP_STATUS } from '@northactive/shared';
import { env } from '../config/env.js';

/**
 * Centralized Application Error Handling Middleware
 */
export function errorHandler(err, req, res, _next) {
  const isAppError = err instanceof AppError;
  const statusCode = isAppError ? err.statusCode : HTTP_STATUS.INTERNAL_SERVER_ERROR;
  const code = isAppError ? err.code : 'INTERNAL_SERVER_ERROR';
  const message = isAppError || env.NODE_ENV !== 'production' ? err.message : 'An unexpected error occurred';

  if (!isAppError && env.NODE_ENV !== 'test') {
    console.error(`[Unhandled Error] [${req.id || 'N/A'}]`, err);
  }

  res.status(statusCode).json({
    status: 'error',
    requestId: req.id || null,
    error: {
      code,
      message,
      ...(err.details ? { details: err.details } : {}),
      ...(env.NODE_ENV === 'development' && !isAppError ? { stack: err.stack } : {})
    }
  });
}
