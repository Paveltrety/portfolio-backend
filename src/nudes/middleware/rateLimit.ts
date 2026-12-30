import { RequestHandler } from 'express';

// A fixed-window global limit, independent of spoofable forwarded IP headers.
export function rateLimit(limit: number, windowMs: number): RequestHandler {
  let count = 0;
  let end = 0;

  return (_req, res, next) => {
    const now = Date.now();
    if (now >= end) {
      count = 0;
      end = now + windowMs;
    }

    if (++count > limit) {
      res
        .set('Retry-After', String(Math.ceil((end - now) / 1000)))
        .status(429)
        .json({ message: 'Too many requests' });
      return;
    }
    next();
  };
}
