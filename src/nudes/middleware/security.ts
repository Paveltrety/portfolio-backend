import { RequestHandler } from 'express';
import cors from 'cors';

export const noCache: RequestHandler = (_req, res, next) => {
  res.set({
    'Cache-Control': 'private, no-store, max-age=0',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
  });
  next();
};

export const requireAllowedOrigin =
  (frontendOrigin: string): RequestHandler =>
  (req, res, next) => {
    const origin = req.get('Origin');
    if (origin && origin !== frontendOrigin) {
      res.status(403).json({ message: 'Forbidden origin' });
      return;
    }
    next();
  };

export const nudesCors = (frontendOrigin: string) =>
  cors({
    origin: frontendOrigin,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Nudes-Request'],
    maxAge: 600,
  });

// The custom header prevents simple cross-site requests and image embedding.
// Writes also require the exact trusted Origin.
export const requireApiRequest =
  (frontendOrigin: string): RequestHandler =>
  (req, res, next) => {
    const write = !['GET', 'HEAD'].includes(req.method);
    if (req.get('X-Nudes-Request') !== '1' || (write && req.get('Origin') !== frontendOrigin)) {
      res.status(403).json({ message: 'Forbidden request' });
      return;
    }
    next();
  };
