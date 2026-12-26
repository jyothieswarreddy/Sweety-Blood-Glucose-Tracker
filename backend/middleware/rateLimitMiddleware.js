/**
 * Lightweight in-memory per-IP rate limiter for sensitive auth endpoints
 * (forgot-password and reset-password) without adding extra dependencies.
 */
function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map();

  return function rateLimiter(req, res, next) {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const record = hits.get(key);

    if (!record || now >= record.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (record.count >= max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        message: message || 'Too many requests. Please try again later.',
      });
    }

    record.count += 1;
    return next();
  };
}

module.exports = {
  createRateLimiter,
};
