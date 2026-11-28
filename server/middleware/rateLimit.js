import { tooMany } from '../utils/errors.js';

const buckets = new Map();

/**
 * Small in-memory limiter suitable for a single Node process. Sensitive
 * endpoints (login, code reset, contact) use this instead of trusting clients.
 */
export function rateLimit({ scope, max = 10, windowMs = 15 * 60 * 1000 }) {
  return (req, _res, next) => {
    const key = `${scope}:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
    const now = Date.now();
    const bucket = buckets.get(key) || { count: 0, resetAt: now + windowMs };
    if (bucket.resetAt <= now) {
      bucket.count = 0;
      bucket.resetAt = now + windowMs;
    }
    bucket.count += 1;
    buckets.set(key, bucket);
    if (bucket.count > max) {
      const seconds = Math.ceil((bucket.resetAt - now) / 1000);
      return next(tooMany(`Too many attempts. Try again in ${seconds} seconds.`, 'rate_limited'));
    }
    return next();
  };
}
