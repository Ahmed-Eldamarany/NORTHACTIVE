import { AppError, HTTP_STATUS } from '@northactive/shared';
import { env } from '../config/env.js';

/**
 * Centralized Application Error Handling Middleware
 */
export function errorHandler(err, req, res, _next) {
  const isAppError = err instanceof AppError;
  const statusCode = isAppError ? err.statusCode : HTTP_STATUS.INTERNAL_SERVER_ERROR;
  const code = isAppError ? err.code : 'INTERNAL_SERVER_ERROR';
  const isPrismaError = err?.name?.startsWith('PrismaClient');
  const message = isAppError
    ? err.message
    : isPrismaError || env.NODE_ENV === 'production'
      ? 'An unexpected error occurred'
      : err.message;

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
      ...(env.NODE_ENV === 'development' && !isAppError && !isPrismaError ? { stack: err.stack } : {})
    }
  });
}
