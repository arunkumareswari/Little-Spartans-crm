import { planClasses } from '../plans/plan-classes.js';
import { ageInMonths } from './age.js';
import { countedDatesFrom, type BatchCalendar } from './batch-calendar.js';
import { sessionsLeft, sessionsUsed } from './enrolment-calendar.js';
import { flagsOf, isEndingSoon, phaseOf, pickCurrent, type EnrolmentPhase, type KidFlag } from './enrolment-phase.js';
import type { ChildRecord, EnrolmentWithContext, ParentRecord } from './kid.types.js';

export interface EnrolmentView {
  id: string;
  program: { id: string; name: string };
  center: { id: string; name: string };
  batch: { id: string; name: string };
  plan: { id: string; name: string } | null;
  phase: EnrolmentPhase;
  termNo: number;
  sessionsTotal: number;
  /** The most missed classes this pack can make up; null when it has no plan (no limit). */
  compensationMax: number | null;
  /** null once withdrawn. */
  sessionsLeft: number | null;
  startDate: string;
  firstSessionDate: string;
  endDate: string;
  classesEnd: string;
  dueDate: string;
  endingSoon: boolean;
  activatedAt: Date;
  ageBandOverrideReason: string | null;
  paymentNote: string | null;
  /** Only on a pack that waits for activation, on the kid's profile: its payment is already recorded. */
  paid?: boolean;
  withdrawnOn: string | null;
  withdrawReason: string | null;
  renewalOfId: string | null;
  renewedById: string | null;
  version: number;
}

export interface Now {
  today: string;
  hhmm: string;
}

export const nowOf = (now: Date): Now => ({ today: new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10), hhmm: new Date(now.getTime() + 330 * 60_000).toISOString().slice(11, 16) });

export function toEnrolmentView(e: EnrolmentWithContext, now: Now, calendar: BatchCalendar | undefined): EnrolmentView {
  const phase = phaseOf(e, now.today);
  let left: number | null = null;
  if (phase !== 'WITHDRAWN' && calendar) {
    const dates = countedDatesFrom(calendar, e.firstSessionDate, e.sessionsTotal);
    left = sessionsLeft(e.sessionsTotal, sessionsUsed(dates, now.today, now.hhmm, e.batch.endTime));
  }
  return {
    id: e.id, program: { id: e.program.id, name: e.program.name }, center: e.center, batch: { id: e.batch.id, name: e.batch.name }, plan: e.plan && { id: e.plan.id, name: e.plan.name },
    phase, termNo: e.termNo, sessionsTotal: e.sessionsTotal, compensationMax: e.plan && planClasses(e.plan, e.program.sessionsPerWeek).compensation, sessionsLeft: left, startDate: e.startDate, firstSessionDate: e.firstSessionDate, endDate: e.endDate, classesEnd: e.classesEnd, dueDate: e.dueDate,
    endingSoon: isEndingSoon(e, now.today), activatedAt: e.activatedAt, ageBandOverrideReason: e.ageBandOverrideReason, paymentNote: e.paymentNote,
    withdrawnOn: e.withdrawnOn, withdrawReason: e.withdrawReason, renewalOfId: e.renewalOfId, renewedById: e.renewedById, version: e.version,
  };
}

export interface KidRow {
  id: string;
  code: string;
  firstName: string;
  lastName: string | null;
  gender: string | null;
  ageMonths: number;
  specialNeeds: boolean;
  flags: KidFlag[];
  primaryGuardian: { name: string; phoneE164: string } | null;
  current: EnrolmentView | null;
}

export function toKidRow(child: ChildRecord, guardian: ParentRecord | null, enrolments: EnrolmentWithContext[], now: Now, calendars: Map<string, BatchCalendar>): KidRow {
  const current = pickCurrent(enrolments, now.today);
  return {
    id: child.id, code: child.code, firstName: child.firstName, lastName: child.lastName, gender: child.gender, ageMonths: ageInMonths(child.dob, now.today), specialNeeds: child.specialNeeds,
    flags: flagsOf({ specialNeeds: child.specialNeeds, dob: child.dob, current }, now.today),
    primaryGuardian: guardian ? { name: guardian.fullName, phoneE164: guardian.phoneE164 } : null,
    current: current ? toEnrolmentView(current, now, calendars.get(current.batchId)) : null,
  };
}
