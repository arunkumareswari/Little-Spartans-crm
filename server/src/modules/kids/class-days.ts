import { addDays } from '../../lib/time-ist.js';
import { coveringHoliday, matchesRule } from '../scheduling/calendar.js';
import type { BatchCalendar } from './batch-calendar.js';
import { isCounted, type CalendarSession } from './enrolment-calendar.js';

export type ClassDayStatus = 'SCHEDULED' | 'PRESENT' | 'ABSENT' | 'WAITING_APPROVAL' | 'NOT_MARKED' | 'HOLIDAY' | 'CANCELLED' | 'COMPENSATION';

export interface ClassDay {
  date: string;
  startTime: string;
  endTime: string;
  status: ClassDayStatus;
  /** 1 … N for the classes of the pack; null for a holiday, a cancelled class or a compensation class. */
  number: number | null;
  /** null for a date whose class is not generated yet (more than 56 days ahead). */
  sessionId: string | null;
}

export interface ClassSession extends CalendarSession {
  id: string;
  startAt: Date;
  endAt: Date;
}

export interface Mark {
  sessionId: string;
  status: 'PRESENT' | 'ABSENT';
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export const istHhmm = (at: Date): string => new Date(at.getTime() + 330 * 60_000).toISOString().slice(11, 16);

/** Every class day of an enrolment from its first class to its last, holidays and cancelled classes included. */
export function classDays(
  cal: BatchCalendar & { sessions: ClassSession[] },
  span: { from: string; to: string; total: number; startTime: string },
  marks: readonly Mark[],
  now: { today: string; hhmm: string },
): ClassDay[] {
  const markOf = new Map(marks.map((m) => [m.sessionId, m]));
  const byDate = new Map<string, ClassSession[]>();
  for (const s of cal.sessions) byDate.set(s.sessionDate, [...(byDate.get(s.sessionDate) ?? []), s]);
  const days: ClassDay[] = [];
  let count = 0;
  const next = (counts: boolean) => (counts && count < span.total ? ++count : null);
  for (let date = span.from; date <= span.to; date = addDays(date, 1)) {
    const existing = byDate.get(date);
    if (!existing) {
      if (!matchesRule(cal.rule, date)) continue;
      const holiday = coveringHoliday(cal.holidays, { date, batchId: cal.rule.id, centerId: cal.rule.centerId });
      days.push({ date, startTime: span.startTime, endTime: cal.endTime, status: holiday ? 'HOLIDAY' : 'SCHEDULED', number: next(!holiday), sessionId: null });
      continue;
    }
    for (const s of [...existing].sort((a, b) => a.startAt.getTime() - b.startAt.getTime())) {
      if (s.status === 'RESCHEDULED') continue; // it shows on its new date
      const endTime = istHhmm(s.endAt);
      const mark = markOf.get(s.id);
      const over = date < now.today || (date === now.today && endTime <= now.hhmm);
      const status: ClassDayStatus =
        s.status === 'HOLIDAY' || s.status === 'CANCELLED' ? s.status
        : mark && mark.approvalStatus === 'PENDING' ? 'WAITING_APPROVAL'
        : mark && mark.approvalStatus === 'APPROVED' ? mark.status
        : over ? 'NOT_MARKED' : 'SCHEDULED';
      days.push({ date, startTime: istHhmm(s.startAt), endTime, status, number: next(isCounted(s)), sessionId: s.id });
    }
  }
  return days;
}
