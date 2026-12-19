import { ValidationError } from '../../core/errors.js';
import { normaliseIndianMobile } from '../../lib/phone.js';
import { addDays } from '../../lib/time-ist.js';
import { minutesOf } from '../scheduling/calendar.js';

/** Pure rules behind enrolling a kid (plan 03, section 5). No database, no clock. */

export interface DateRange {
  from: string;
  to: string;
}

/** The part of an enrolment the overlap rules need. */
export interface EnrolmentSpan {
  status: 'ACTIVE' | 'WITHDRAWN' | 'PENDING';
  firstSessionDate: string;
  endDate: string;
  withdrawnOn: string | null;
}

/** K-24 / K-50: a withdrawn enrolment holds its seat only until the day before it was withdrawn. */
export function effectiveEnd(e: EnrolmentSpan): string {
  return e.status === 'WITHDRAWN' && e.withdrawnOn ? minDate(e.endDate, addDays(e.withdrawnOn, -1)) : e.endDate;
}

const minDate = (a: string, b: string) => (a < b ? a : b);

export function overlaps(e: EnrolmentSpan, range: DateRange): boolean {
  return e.firstSessionDate <= range.to && effectiveEnd(e) >= range.from;
}

/** K-24: seats left in a batch for a date range (never below 0). */
export function seatsLeft(capacity: number, inBatch: readonly EnrolmentSpan[], range: DateRange): number {
  return Math.max(0, capacity - inBatch.filter((e) => overlaps(e, range)).length);
}

export interface KidEnrolmentView extends EnrolmentSpan {
  programId: string;
  batch: { id: string; name: string; daysOfWeek: number[]; startTime: string; endTime: string };
}

export type EnrolmentProblem =
  | { code: 'ALREADY_ENROLLED'; message: string }
  | { code: 'TIME_CLASH'; message: string };

/**
 * K-25 (same program overlapping) and K-26 (same weekday with overlapping times) for the
 * kid's other enrolments. Returns the first problem, or null.
 */
export function kidConflict(
  others: readonly KidEnrolmentView[],
  candidate: { programId: string; batch: { daysOfWeek: number[]; startTime: string; endTime: string } },
  range: DateRange,
): EnrolmentProblem | null {
  const live = others.filter((e) => overlaps(e, range));
  const samePrograms = live.find((e) => e.programId === candidate.programId);
  if (samePrograms) return { code: 'ALREADY_ENROLLED', message: `This kid is already enrolled in this program (${samePrograms.batch.name}) for those dates.` };
  for (const e of live) {
    const sharesDay = e.batch.daysOfWeek.some((d) => candidate.batch.daysOfWeek.includes(d));
    const timesOverlap = minutesOf(candidate.batch.startTime) < minutesOf(e.batch.endTime) && minutesOf(e.batch.startTime) < minutesOf(candidate.batch.endTime);
    if (sharesDay && timesOverlap) return { code: 'TIME_CLASH', message: `This batch clashes with ${e.batch.name}, which the kid attends at the same time.` };
  }
  return null;
}

export interface GuardianInput {
  phone: string;
  fullName: string;
  relationship: 'MOTHER' | 'FATHER' | 'GUARDIAN' | 'OTHER';
  email?: string | null | undefined;
  isPrimary?: boolean | undefined;
}

export interface NormalisedGuardian extends Omit<GuardianInput, 'phone' | 'isPrimary'> {
  phoneE164: string;
  isPrimary: boolean;
}

/** K-03 + K-07: valid distinct phones, one or two guardians, exactly one primary. */
export function normaliseGuardians(input: readonly GuardianInput[]): NormalisedGuardian[] {
  const problems: { path: string; message: string }[] = [];
  const result: NormalisedGuardian[] = input.map((g, i) => {
    const phoneE164 = normaliseIndianMobile(g.phone);
    if (!phoneE164) problems.push({ path: `guardians/${i}/phone`, message: 'Enter a valid 10-digit mobile number' });
    return { fullName: g.fullName.trim(), relationship: g.relationship, email: g.email?.trim() || null, phoneE164: phoneE164 ?? '', isPrimary: g.isPrimary === true };
  });
  if (result.length < 1 || result.length > 2) problems.push({ path: 'guardians', message: 'Add one or two parents or guardians' });
  if (new Set(result.map((g) => g.phoneE164)).size !== result.length) problems.push({ path: 'guardians/1/phone', message: 'The two guardians need different mobile numbers' });
  if (result.length === 1) result[0]!.isPrimary = true;
  if (result.filter((g) => g.isPrimary).length !== 1) problems.push({ path: 'guardians', message: 'Choose exactly one primary guardian' });
  if (problems.length > 0) throw new ValidationError('Please fix the highlighted fields', problems);
  return result;
}

/** K-28: a renewal starts the day after the previous term ends unless the admin picks a date. */
export const defaultRenewalStart = (previousEndDate: string): string => addDays(previousEndDate, 1);

/** K-21: start dates run from 30 days back to 90 days ahead. */
export function startDateInRange(startDate: string, today: string): boolean {
  return startDate >= addDays(today, -30) && startDate <= addDays(today, 90);
}
