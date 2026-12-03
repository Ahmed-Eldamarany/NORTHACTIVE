/**
 * Creates an in-memory sliding/fixed-window rate limiter middleware.
 *
 * @param {object} [options]
 * @param {number} [options.windowMs=60000] - Window duration in milliseconds
 * @param {number} [options.max=120] - Maximum requests allowed per key per window
 * @param {(req: import('express').Request) => string} [options.keyGenerator] - Function to derive rate limit key
 * @param {(req: import('express').Request) => boolean} [options.skip] - Return true to bypass rate limiting
 * @returns {import('express').RequestHandler}
 */
export function createRateLimiter({
  windowMs = 60_000,
  max = 120,
  keyGenerator = (req) => req.ip || req.socket?.remoteAddress || 'unknown',
  skip = () => false
} = {}) {
  const hits = new Map();

  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (now >= entry.resetAt) {
        hits.delete(key);
      }
    }
  }, Math.max(windowMs, 1000));

  if (typeof cleanupInterval.unref === 'function') {
    cleanupInterval.unref();
  }

  return function rateLimitMiddleware(req, res, next) {
    if (skip(req)) {
      return next();
    }

    const key = keyGenerator(req);
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || now >= entry.resetAt) {
      entry = {
        count: 0,
        resetAt: now + windowMs
      };
      hits.set(key, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    const resetSeconds = Math.ceil(entry.resetAt / 1000);

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetSeconds));

    if (entry.count > max) {
      return res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests, please try again later.'
        }
      });
    }

    return next();
  };
}
