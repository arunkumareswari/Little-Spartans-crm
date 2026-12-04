/**
 * Business time helpers. The academy runs on Asia/Kolkata, a fixed UTC+05:30
 * offset with no daylight saving, so plain arithmetic is exact and no timezone
 * library is needed.
 *
 * Calendar dates cross the API as "YYYY-MM-DD" strings and are stored in
 * `@db.Date` columns (Prisma returns them as UTC-midnight Date objects).
 * Instants (session start/end) are real UTC timestamps.
 */
const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;
const DAY_MS = 86_400_000;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** Today's calendar date in IST, e.g. "2026-12-01". */
export function todayIst(now: Date): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Parses "YYYY-MM-DD" into a UTC-midnight Date; throws on impossible dates like 2026-02-30. */
export function isoToDate(iso: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error(`Invalid date "${iso}", expected YYYY-MM-DD`);
  const date = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) throw new Error(`Invalid date "${iso}"`);
  return date;
}

export function dateToIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The UTC instant at which `hhmm` (IST wall-clock) occurs on the IST calendar `date`. */
export function istDateTimeToUtc(date: string, hhmm: string): Date {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!match) throw new Error(`Invalid time "${hhmm}", expected HH:mm`);
  const midnightUtc = isoToDate(date).getTime();
  return new Date(midnightUtc + (Number(match[1]) * 60 + Number(match[2])) * 60_000 - IST_OFFSET_MS);
}

/** ISO weekday: Monday = 1 … Sunday = 7. */
export function isoWeekday(date: string): number {
  const day = isoToDate(date).getUTCDay(); // 0 = Sunday
  return day === 0 ? 7 : day;
}

export function weekdayLabel(isoDay: number): string {
  return WEEKDAYS[isoDay - 1] ?? '?';
}

export function addDays(date: string, days: number): string {
  return dateToIso(new Date(isoToDate(date).getTime() + days * DAY_MS));
}

/** Every date from `from` to `to`, inclusive. Empty when `from` is after `to`. */
export function eachDate(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
  return dates;
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((isoToDate(to).getTime() - isoToDate(from).getTime()) / DAY_MS);
}
