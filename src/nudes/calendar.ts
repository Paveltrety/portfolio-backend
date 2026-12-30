import dayjs from '../utils/dayjs';

export type NudesRole = 'viewer' | 'editor';

const DATE_FORMAT = 'YYYY-MM-DD';
const JANUARY = 0;

// Keep calendar days independent of the server's local time zone.
const parseDate = (date: string) => dayjs.utc(date, DATE_FORMAT, true);

export const calendarDates = (year: number) => {
  const start = parseDate(`${year}-01-01`);
  return Array.from({ length: start.daysInMonth() }, (_, index) => start.add(index, 'day').format(DATE_FORMAT));
};

export const validCalendarDate = (date: string, year: number) => {
  const parsed = parseDate(date);
  return parsed.isValid() && parsed.year() === year && parsed.month() === JANUARY;
};

export const localDate = (now: Date, timeZone: string) => dayjs(now).tz(timeZone).format(DATE_FORMAT);

export const canReadPhoto = (role: NudesRole, date: string, today: string) =>
  role === 'editor' || parseDate(date).isSameOrBefore(parseDate(today), 'day');

export function roleForId(id: string, viewerId: string, editorId: string): NudesRole | null {
  if (id === editorId) return 'editor';
  if (id === viewerId) return 'viewer';
  return null;
}
