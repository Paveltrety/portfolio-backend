import express, { RequestHandler } from 'express';
import { validCalendarDate } from '../calendar';
import { MAX_UPLOAD_BYTES } from '../photos';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const requireDate =
  (year: number): RequestHandler =>
  (req, res, next) => {
    if (typeof req.params.date !== 'string' || !validCalendarDate(req.params.date, year)) {
      if (req.method === 'PUT') console.warn('[nudes] Upload rejected: Invalid calendar date');
      res.status(400).json({ message: 'Invalid calendar date' });
      return;
    }
    next();
  };

export const requireImageType: RequestHandler = (req, res, next) => {
  if (!IMAGE_TYPES.includes(req.get('Content-Type') ?? '')) {
    console.warn('[nudes] Upload rejected: Unsupported image content type');
    res.status(415).json({ message: 'Use JPEG, PNG or WebP' });
    return;
  }
  next();
};

export const parseImage = express.raw({ type: IMAGE_TYPES, limit: MAX_UPLOAD_BYTES, inflate: false });
