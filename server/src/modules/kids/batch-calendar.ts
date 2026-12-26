import type { Repositories } from '../../db/unit-of-work.js';
import { addDays } from '../../lib/time-ist.js';
import type { ClassSession } from './class-days.js';
import type { HolidayView } from '../scheduling/calendar.js';
import { MAX_LOOKAHEAD_DAYS, projectCountedDates, type BatchRuleView, type CalendarSession } from './enrolment-calendar.js';

export type CalendarRepos = Pick<Repositories, 'classSessions' | 'holidays'>;

export interface BatchCalendar {
  rule: BatchRuleView;
  endTime: string;
  sessions: CalendarSession[];
  holidays: HolidayView[];
}

export interface BatchForCalendar {
  id: string;
  centerId: string;
  daysOfWeek: number[];
  endTime: string;
  validFrom: string;
  validTo: string | null;
  generatedThrough: string | null;
}

/** Everything the end-date maths needs for one batch, loaded once (K-32). */
export async function loadBatchCalendar(repos: CalendarRepos, batch: BatchForCalendar): Promise<BatchCalendar & { sessions: ClassSession[] }> {
  const sessions = batch.generatedThrough
    ? await repos.classSessions.list({ from: batch.validFrom, to: batch.generatedThrough, batchId: batch.id })
    : [];
  const holidays = await repos.holidays.overlapping({ from: batch.validFrom, to: addDays(batch.validFrom, MAX_LOOKAHEAD_DAYS) });
  return {
    rule: { id: batch.id, centerId: batch.centerId, daysOfWeek: batch.daysOfWeek, validFrom: batch.validFrom, validTo: batch.validTo },
    endTime: batch.endTime,
    sessions,
    holidays,
  };
}

// Kids of one batch usually share a start date and a term length: work each pair out once per loaded calendar.
const counted = new WeakMap<BatchCalendar, Map<string, string[]>>();

export function countedDatesFrom(cal: BatchCalendar, from: string, total: number): string[] {
  const seen = counted.get(cal) ?? new Map<string, string[]>();
  counted.set(cal, seen);
  const key = `${from}|${total}`;
  const dates = seen.get(key) ?? projectCountedDates(cal.rule, cal.sessions, cal.holidays, from, total);
  seen.set(key, dates);
  return dates;
}
