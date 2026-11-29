/**
 * Calendar helpers for the web app. The academy works in Asia/Kolkata:
 * dates are "YYYY-MM-DD" strings (never shifted by the browser's time zone)
 * and instants are shown in IST. Mirrors server/src/lib/time-ist.ts.
 */
const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export const IST_TZ = 'Asia/Kolkata';

const parse = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

export function todayIst(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return new Date(parse(date).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** ISO weekday, Monday = 1 … Sunday = 7. */
export function isoWeekday(date: string): number {
  const day = parse(date).getUTCDay();
  return day === 0 ? 7 : day;
}

export function mondayOf(date: string): string {
  return addDays(date, 1 - isoWeekday(date));
}

export function weekDates(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function dayLabel(isoDay: number): string {
  return DAY_NAMES[isoDay - 1] ?? '?';
}

export function daysLabel(days: number[]): string {
  return [...days].sort((a, b) => a - b).map(dayLabel).join('/');
}

/** Same format as the server's default batch name, so the form can preview it. */
export function defaultBatchName(programName: string, days: number[], startTime: string): string {
  return `${programName} · ${daysLabel(days)} ${startTime}`;
}

const dateOnly = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...options });
const timeOnly = new Intl.DateTimeFormat('en-IN', { timeZone: IST_TZ, hour: 'numeric', minute: '2-digit', hour12: true });

/** "Tue, 1 Dec" */
export function formatDateShort(date: string): string {
  return dateOnly({ weekday: 'short', day: 'numeric', month: 'short' }).format(parse(date));
}

/** "Tuesday, 1 December 2026" */
export function formatDateLong(date: string): string {
  return dateOnly({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(parse(date));
}

/** "1 Dec 2026" */
export function formatDateMedium(date: string): string {
  return dateOnly({ day: 'numeric', month: 'short', year: 'numeric' }).format(parse(date));
}

/** "4:00 pm" in IST. */
export function formatTime(iso: string): string {
  return timeOnly.format(new Date(iso));
}

/** "4:00 – 5:00 pm" in IST. */
export function formatTimeRange(startIso: string, endIso: string): string {
  const start = formatTime(startIso);
  const end = formatTime(endIso);
  return start.slice(-2) === end.slice(-2) ? `${start.slice(0, -2).trim()} – ${end}` : `${start} – ${end}`;
}

/** "30 Nov – 6 Dec 2026" (years shown on both ends when the week crosses New Year). */
export function formatWeekRange(monday: string): string {
  const end = addDays(monday, 6);
  const crossesYear = monday.slice(0, 4) !== end.slice(0, 4);
  const start = dateOnly({ day: 'numeric', month: 'short', ...(crossesYear ? { year: 'numeric' } : {}) }).format(parse(monday));
  return `${start} – ${formatDateMedium(end)}`;
}

export function groupByDate<T extends { sessionDate: string }>(items: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) map.set(item.sessionDate, [...(map.get(item.sessionDate) ?? []), item]);
  return map;
}

const clockFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit', hour12: true });

/** "16:00" → "4:00 pm" (a wall-clock time, no zone conversion). */
export function formatClock(hhmm: string): string {
  return clockFormat.format(new Date(`1970-01-01T${hhmm}:00.000Z`));
}

/** "16:00","17:00" → "4:00 – 5:00 pm" */
export function formatClockRange(start: string, end: string): string {
  const a = formatClock(start);
  const b = formatClock(end);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -2).trim()} – ${b}` : `${a} – ${b}`;
}
