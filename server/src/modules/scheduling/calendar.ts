import { ValidationError } from '../../core/errors.js';
import { addDays, eachDate, isoToDate, isoWeekday, istDateTimeToUtc, weekdayLabel } from '../../lib/time-ist.js';

/**
 * Pure scheduling rules (plan S-01 … S-40). No database, no clock: everything
 * that matters is passed in, so these functions are trivially unit-testable.
 */

export const HORIZON_DAYS = 56;
export const MIN_DURATION_MINUTES = 30;
export const MAX_DURATION_MINUTES = 180;
export const MAX_CAPACITY = 40;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface BatchShapeInput {
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  capacity: number;
  validFrom: string;
  validTo: string | null;
}

export interface FieldProblem {
  path: string;
  message: string;
}

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return h * 60 + m;
}

function validDate(iso: string): boolean {
  try {
    isoToDate(iso);
    return true;
  } catch {
    return false;
  }
}

/** S-02: format, order and duration (30–180 min) of a start/end pair. Reused by batches and rescheduling. */
export function validateTimes(startTime: string, endTime: string): FieldProblem[] {
  const problems: FieldProblem[] = [];
  if (!TIME_PATTERN.test(startTime)) problems.push({ path: 'startTime', message: 'Enter the start time as HH:mm (for example 16:00)' });
  if (!TIME_PATTERN.test(endTime)) {
    problems.push({ path: 'endTime', message: 'Enter the end time as HH:mm (for example 17:00)' });
  } else if (TIME_PATTERN.test(startTime)) {
    const minutes = minutesOf(endTime) - minutesOf(startTime);
    if (minutes <= 0) problems.push({ path: 'endTime', message: 'The end time must be after the start time' });
    else if (minutes < MIN_DURATION_MINUTES || minutes > MAX_DURATION_MINUTES) {
      problems.push({ path: 'endTime', message: `A session must last between ${MIN_DURATION_MINUTES} and ${MAX_DURATION_MINUTES} minutes` });
    }
  }
  return problems;
}

/** "16:00" + 60 → "17:00"; null when the result would pass midnight. */
export function addMinutesToTime(hhmm: string, minutes: number): string | null {
  const total = minutesOf(hhmm) + minutes;
  if (total >= 24 * 60) return null;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** S-01 … S-04: validates and normalises the recurring-schedule part of a batch. */
export function normaliseBatchShape(input: BatchShapeInput): BatchShapeInput {
  const problems: FieldProblem[] = [];

  const days = [...new Set(input.daysOfWeek)].sort((a, b) => a - b);
  if (days.length === 0 || days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
    problems.push({ path: 'daysOfWeek', message: 'Choose at least one day of the week' });
  }

  problems.push(...validateTimes(input.startTime, input.endTime));

  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > MAX_CAPACITY) {
    problems.push({ path: 'capacity', message: `Capacity must be a whole number from 1 to ${MAX_CAPACITY}` });
  }

  if (!validDate(input.validFrom)) problems.push({ path: 'validFrom', message: 'Enter a valid start date' });
  if (input.validTo !== null) {
    if (!validDate(input.validTo)) problems.push({ path: 'validTo', message: 'Enter a valid end date' });
    else if (validDate(input.validFrom) && input.validTo < input.validFrom) {
      problems.push({ path: 'validTo', message: 'The end date cannot be before the start date' });
    }
  }

  if (problems.length > 0) throw new ValidationError('Please fix the highlighted fields', problems);
  return { ...input, daysOfWeek: days };
}

/** S-06: "Multi-Sports Movers · Tue/Thu 16:00". */
export function defaultBatchName(programName: string, daysOfWeek: number[], startTime: string): string {
  return `${programName} · ${[...daysOfWeek].sort((a, b) => a - b).map(weekdayLabel).join('/')} ${startTime}`;
}

export interface DateWindow {
  from: string;
  to: string;
}

/** S-20: the dates still to generate for a batch, or null when there is nothing to do. */
export function generationWindow(
  batch: { validFrom: string; validTo: string | null; generatedThrough: string | null },
  today: string,
): DateWindow | null {
  const horizon = addDays(today, HORIZON_DAYS);
  const to = batch.validTo !== null && batch.validTo < horizon ? batch.validTo : horizon;
  let from = batch.validFrom > today ? batch.validFrom : today;
  if (batch.generatedThrough !== null) {
    const next = addDays(batch.generatedThrough, 1);
    if (next > from) from = next;
  }
  return from > to ? null : { from, to };
}

export interface Occurrence {
  date: string;
  startAt: Date;
  endAt: Date;
}

/**
 * S-21 / S-22: every dated session a rule produces inside a window.
 * With `notBefore` set (batch creation) occurrences that already started are skipped.
 */
export function occurrences(
  rule: { daysOfWeek: number[]; startTime: string; endTime: string },
  window: DateWindow,
  notBefore: Date | null,
): Occurrence[] {
  const result: Occurrence[] = [];
  for (const date of eachDate(window.from, window.to)) {
    if (!rule.daysOfWeek.includes(isoWeekday(date))) continue;
    const startAt = istDateTimeToUtc(date, rule.startTime);
    if (notBefore && startAt <= notBefore) continue;
    result.push({ date, startAt, endAt: istDateTimeToUtc(date, rule.endTime) });
  }
  return result;
}

export interface HolidayView {
  id: string;
  scope: 'GLOBAL' | 'CENTER' | 'BATCH';
  centerId: string | null;
  batchId: string | null;
  dateFrom: string;
  dateTo: string;
  createdAt: Date;
}

export interface SessionTarget {
  date: string;
  batchId: string;
  centerId: string;
}

/** S-40: does this (non-deleted) holiday apply to a session? */
export function holidayCovers(holiday: HolidayView, session: SessionTarget): boolean {
  if (session.date < holiday.dateFrom || session.date > holiday.dateTo) return false;
  switch (holiday.scope) {
    case 'GLOBAL':
      return true;
    case 'CENTER':
      return holiday.centerId === session.centerId;
    case 'BATCH':
      return holiday.batchId === session.batchId;
  }
}

const SCOPE_RANK = { BATCH: 0, CENTER: 1, GLOBAL: 2 } as const;

/** S-23: the holiday that wins when several cover a session: BATCH > CENTER > GLOBAL, then earliest created. */
export function coveringHoliday(holidays: readonly HolidayView[], session: SessionTarget): HolidayView | null {
  const matches = holidays.filter((h) => holidayCovers(h, session));
  matches.sort((a, b) => SCOPE_RANK[a.scope] - SCOPE_RANK[b.scope] || a.createdAt.getTime() - b.createdAt.getTime());
  return matches[0] ?? null;
}

/** Does a REGULAR session date still belong to a batch rule (weekday and validity range)? Used by S-31/S-32. */
export function matchesRule(rule: { daysOfWeek: number[]; validFrom: string; validTo: string | null }, date: string): boolean {
  return rule.daysOfWeek.includes(isoWeekday(date)) && date >= rule.validFrom && (rule.validTo === null || date <= rule.validTo);
}
