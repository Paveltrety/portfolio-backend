import dayjs from '../utils/dayjs';

export type NudesRole = 'viewer' | 'editor';

const DATE_FORMAT = 'YYYY-MM-DD';

const calendarStart = (year: number) => `${year - 1}-12-30`;
const calendarEnd = (year: number) => `${year}-01-31`;

// Keep calendar days independent of the server's local time zone.
const parseDate = (date: string) => dayjs.utc(date, DATE_FORMAT, true);

export const calendarDates = (year: number) => {
  const start = parseDate(calendarStart(year));
  const end = parseDate(calendarEnd(year));
  return Array.from({ length: end.diff(start, 'day') + 1 }, (_, index) => start.add(index, 'day').format(DATE_FORMAT));
};

export const validCalendarDate = (date: string, year: number) => {
  const parsed = parseDate(date);
  return parsed.isValid() && date >= calendarStart(year) && date <= calendarEnd(year);
};

export const localDate = (now: Date, timeZone: string) => dayjs(now).tz(timeZone).format(DATE_FORMAT);

export const canReadPhoto = (role: NudesRole, date: string, today: string) =>
  role === 'editor' || parseDate(date).isSameOrBefore(parseDate(today), 'day');

export function roleForId(id: string, viewerId: string, editorId: string): NudesRole | null {
  if (id === editorId) return 'editor';
  if (id === viewerId) return 'viewer';
  return null;
}
