import { RequestHandler } from 'express';
import { calendarDates, canReadPhoto, NudesRole } from '../calendar';
import { NudesConfig } from '../config';
import { NudesDependencies } from '../types';

export const createCalendarController =
  (config: NudesConfig, photos: NudesDependencies['photos'], today: () => string): RequestHandler =>
  async (_req, res) => {
    const role = res.locals.role as NudesRole;
    const unlockedToday = today();
    const present = new Set(await photos.list());

    res.json({
      year: config.year,
      timeZone: config.timeZone,
      today: unlockedToday,
      days: calendarDates(config.year).map((date) => {
        const unlocked = canReadPhoto(role, date, unlockedToday);
        return { date, unlocked, hasPhoto: unlocked && present.has(date) };
      }),
    });
  };
