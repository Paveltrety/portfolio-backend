import { ErrorRequestHandler, RequestHandler } from 'express';
import { InvalidPhotoError } from '../photos';

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ message: 'Not found' });
};

export const serviceUnavailable: RequestHandler = (_req, res) => {
  res.status(503).json({ message: 'Service unavailable' });
};

export const handleNudesError: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof InvalidPhotoError) {
    console.warn('[nudes] Upload rejected:', error.message);
    res.status(400).json({ message: error.message });
    return;
  }
  if (error.type === 'entity.too.large') {
    if (req.method === 'PUT') console.warn('[nudes] Upload rejected: Request too large');
    res.status(413).json({ message: 'Request too large' });
    return;
  }
  if (error.status === 400 || error.status === 415) {
    if (req.method === 'PUT') console.warn('[nudes] Upload rejected: Invalid request body');
    res.status(error.status).json({ message: 'Invalid request body' });
    return;
  }

  // Never log tokens, paths, photos, Telegram payloads or Mongo credentials.
  console.error('[nudes] Request failed');
  res.status(500).json({ message: 'Internal server error' });
};
