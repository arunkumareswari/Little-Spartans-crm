import { addDays } from '../../lib/time-ist.js';
import { ageInMonths, inAgeBand } from './age.js';

export type EnrolmentPhase = 'PENDING' | 'UPCOMING' | 'RUNNING' | 'ENDED' | 'WITHDRAWN';
export type KidFlag = 'specialNeeds' | 'outsideAgeBand' | 'reEnrolled' | 'endingSoon';

export const ENDING_SOON_DAYS = 14;

export interface EnrolmentDates {
  status: 'ACTIVE' | 'WITHDRAWN' | 'PENDING';
  firstSessionDate: string;
  endDate: string;
  /** Later than endDate while make-up classes remain. */
  dueDate?: string;
}

/** K-40 */
export function phaseOf(e: EnrolmentDates, today: string): EnrolmentPhase {
  if (e.status === 'WITHDRAWN') return 'WITHDRAWN';
  if (e.status === 'PENDING') return 'PENDING'; // waiting for payment and activation
  if (today < e.firstSessionDate) return 'UPCOMING';
  if (today > (e.dueDate ?? e.endDate)) return 'ENDED';
  return 'RUNNING';
}

/** K-41 (BR-13) */
export function isEndingSoon(e: EnrolmentDates, today: string): boolean {
  return phaseOf(e, today) === 'RUNNING' && (e.dueDate ?? e.endDate) <= addDays(today, ENDING_SOON_DAYS);
}

const RANK: Record<EnrolmentPhase, number> = { RUNNING: 0, UPCOMING: 1, PENDING: 2, ENDED: 3, WITHDRAWN: 4 };

/** K-43: running first, then upcoming, then the most recent ended or withdrawn one. */
export function pickCurrent<T extends EnrolmentDates & { startDate: string }>(enrolments: readonly T[], today: string): T | null {
  const sorted = [...enrolments].sort(
    (a, b) => RANK[phaseOf(a, today)] - RANK[phaseOf(b, today)] || b.startDate.localeCompare(a.startDate),
  );
  return sorted[0] ?? null;
}

export interface FlagInput {
  specialNeeds: boolean;
  dob: string;
  current: (EnrolmentDates & { termNo: number; ageBandOverrideReason: string | null; program: { minAgeMonths: number; maxAgeMonths: number } }) | null;
}

/** K-42 */
export function flagsOf({ specialNeeds, dob, current }: FlagInput, today: string): KidFlag[] {
  const flags: KidFlag[] = [];
  if (specialNeeds) flags.push('specialNeeds');
  if (current) {
    const phase = phaseOf(current, today);
    const live = phase === 'RUNNING' || phase === 'UPCOMING';
    if (current.ageBandOverrideReason || (live && !inAgeBand(ageInMonths(dob, today), current.program))) flags.push('outsideAgeBand');
    if (current.termNo > 1) flags.push('reEnrolled');
    if (isEndingSoon(current, today)) flags.push('endingSoon');
  }
  return flags;
}
