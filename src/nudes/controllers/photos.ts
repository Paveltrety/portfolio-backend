import { RequestHandler } from 'express';
import { calendarDates, canReadPhoto, NudesRole } from '../calendar';
import { NudesConfig } from '../config';
import { sanitizePhoto } from '../photos';
import { NudesDependencies } from '../types';

export function createPhotosController(config: NudesConfig, photos: NudesDependencies['photos'], today: () => string) {
  const get: RequestHandler = async (req, res) => {
    const date = req.params.date as string;
    if (!canReadPhoto(res.locals.role as NudesRole, date, today())) {
      res.status(403).json({ message: 'Date is locked' });
      return;
    }

    const photo = await photos.read(date);
    if (!photo) {
      res.status(404).json({ message: 'Photo not found' });
      return;
    }

    res.set({ 'Content-Type': 'image/jpeg', 'Content-Length': String(photo.length), 'Content-Disposition': 'inline' }).end(photo);
  };

  const save: RequestHandler = async (req, res) => {
    if (!Buffer.isBuffer(req.body)) {
      console.warn('[nudes] Upload rejected: Missing image body');
      res.status(400).json({ message: 'Missing image' });
      return;
    }

    const photo = await sanitizePhoto(req.body, req.get('Content-Type')!);
    await photos.write(req.params.date as string, photo);
    res.status(204).end();
  };

  const remove: RequestHandler = async (req, res) => {
    await photos.delete(req.params.date as string);
    res.status(204).end();
  };

  const removeAll: RequestHandler = async (_req, res) => {
    for (const date of calendarDates(config.year)) await photos.delete(date);
    res.status(204).end();
  };

  return { get, save, remove, removeAll };
}
