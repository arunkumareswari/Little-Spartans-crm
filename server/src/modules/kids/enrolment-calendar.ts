import { addDays } from '../../lib/time-ist.js';
import { coveringHoliday, matchesRule, type HolidayView } from '../scheduling/calendar.js';

/** The part of a Module 1 session that enrolment maths needs. */
export interface CalendarSession {
  sessionDate: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'RESCHEDULED' | 'HOLIDAY';
  compCreditGranted: boolean;
}

export interface BatchRuleView {
  id: string;
  centerId: string;
  daysOfWeek: number[];
  validFrom: string;
  validTo: string | null;
}

/** Longest look-ahead when a batch has no end date (3 years of weekly classes is far more than any term). */
export const MAX_LOOKAHEAD_DAYS = 1100;

/**
 * K-31: a session counts towards an enrolment when it is scheduled or completed (a moved
 * session counts at its new date), or when it was cancelled and the kid got a comp credit instead.
 */
export function isCounted(session: Pick<CalendarSession, 'status' | 'compCreditGranted'>): boolean {
  if (session.status === 'SCHEDULED' || session.status === 'COMPLETED') return true;
  return session.status === 'CANCELLED' && session.compCreditGranted;
}

/**
 * K-30 / K-32: the dates of the first `n` counted sessions on or after `from`.
 * Dates that have generated sessions use them; other dates that match the batch rule are
 * projected (counted unless a holiday covers them). Stops at the batch's `validTo`, so a
 * result shorter than `n` means "the batch ends too soon".
 */
export function projectCountedDates(
  rule: BatchRuleView,
  sessions: readonly CalendarSession[],
  holidays: readonly HolidayView[],
  from: string,
  n: number,
): string[] {
  const byDate = new Map<string, CalendarSession[]>();
  for (const s of sessions) byDate.set(s.sessionDate, [...(byDate.get(s.sessionDate) ?? []), s]);
  const last = rule.validTo ?? addDays(from, MAX_LOOKAHEAD_DAYS);
  const dates: string[] = [];
  for (let date = from; date <= last && dates.length < n; date = addDays(date, 1)) {
    const existing = byDate.get(date);
    if (existing) {
      for (const s of existing) if (isCounted(s) && dates.length < n) dates.push(date);
    } else if (matchesRule(rule, date) && !coveringHoliday(holidays, { date, batchId: rule.id, centerId: rule.centerId })) {
      dates.push(date);
    }
  }
  return dates;
}

/** A pack that starts today joins from tomorrow once today's class is over: that class is not one of its sessions. */
export function firstOpenDay(from: string, today: string, nowHhmmIst: string, batchEndTime: string): string {
  return from === today && batchEndTime <= nowHhmmIst ? addDays(today, 1) : from;
}

/** Counted sessions already over: earlier dates, plus today's when the class has ended. */
export function sessionsUsed(countedDates: readonly string[], today: string, nowHhmmIst: string, batchEndTime: string): number {
  return countedDates.filter((d) => d < today || (d === today && batchEndTime <= nowHhmmIst)).length;
}

export const sessionsLeft = (total: number, used: number): number => Math.max(0, total - used);
