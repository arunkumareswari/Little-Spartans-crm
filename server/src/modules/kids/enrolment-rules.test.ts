import { describe, expect, it } from 'vitest';
import { defaultRenewalStart, effectiveEnd, kidConflict, normaliseGuardians, overlaps, seatsLeft, startDateInRange, type EnrolmentSpan, type KidEnrolmentView } from './enrolment-rules.js';

const span = (over: Partial<EnrolmentSpan> = {}): EnrolmentSpan => ({ status: 'ACTIVE', firstSessionDate: '2026-12-01', endDate: '2027-02-25', withdrawnOn: null, ...over });
const batch = { id: 'b1', name: 'Gamers Tue/Thu', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00' };
const view = (over: Partial<KidEnrolmentView> = {}): KidEnrolmentView => ({ ...span(), programId: 'p1', batch, ...over });
const RANGE = { from: '2026-12-01', to: '2027-02-25' };

describe('K-24 capacity', () => {
  it('counts only enrolments that overlap the dates', () => {
    const inBatch = [span(), span({ firstSessionDate: '2027-03-02', endDate: '2027-05-27' })];
    expect(seatsLeft(2, inBatch, RANGE)).toBe(1);
    expect(seatsLeft(1, [span(), span()], RANGE)).toBe(0);
  });
  it('K-50 a withdrawn kid frees the seat from the withdrawal day', () => {
    const withdrawn = span({ status: 'WITHDRAWN', withdrawnOn: '2027-01-12' });
    expect(effectiveEnd(withdrawn)).toBe('2027-01-11');
    expect(seatsLeft(1, [withdrawn], { from: '2027-01-12', to: '2027-02-25' })).toBe(1);
    expect(overlaps(withdrawn, { from: '2027-01-05', to: '2027-01-11' })).toBe(true);
  });
});

describe('K-25 / K-26 kid conflicts', () => {
  const candidate = { programId: 'p1', batch: { daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00' } };
  it('K-25 same program at the same time is refused', () => {
    expect(kidConflict([view()], candidate, RANGE)?.code).toBe('ALREADY_ENROLLED');
  });
  it('K-25 a finished or withdrawn-before term does not block a renewal', () => {
    expect(kidConflict([view({ endDate: '2026-11-30' })], candidate, RANGE)).toBeNull();
    expect(kidConflict([view({ status: 'WITHDRAWN', withdrawnOn: '2026-12-01' })], candidate, RANGE)).toBeNull();
  });
  it('K-26 another program on the same weekday with overlapping times clashes', () => {
    const other = view({ programId: 'p2', batch: { ...batch, name: 'Yoga', startTime: '17:30', endTime: '18:30' } });
    expect(kidConflict([other], candidate, RANGE)?.code).toBe('TIME_CLASH');
  });
  it('K-26 back-to-back classes, or different weekdays, are fine', () => {
    const backToBack = view({ programId: 'p2', batch: { ...batch, startTime: '18:00', endTime: '19:00' } });
    const otherDay = view({ programId: 'p2', batch: { ...batch, daysOfWeek: [3, 5] } });
    expect(kidConflict([backToBack, otherDay], candidate, RANGE)).toBeNull();
  });
});

describe('K-03 / K-07 guardians', () => {
  const mum = { phone: '98400 12345', fullName: ' Priya ', relationship: 'MOTHER' as const };
  it('K-03 normalises phones to E.164 and trims names', () => {
    const [g] = normaliseGuardians([mum]);
    expect(g).toMatchObject({ phoneE164: '+919840012345', fullName: 'Priya', isPrimary: true });
  });
  it('K-03 an invalid phone names the field', () => {
    expect(() => normaliseGuardians([{ ...mum, phone: '123' }])).toThrow(expect.objectContaining({ details: [{ path: 'guardians/0/phone', message: expect.any(String) }] }));
  });
  it('K-07 needs one or two guardians with different phones and exactly one primary', () => {
    expect(() => normaliseGuardians([])).toThrow();
    expect(() => normaliseGuardians([mum, mum])).toThrow();
    const dad = { phone: '98400 54321', fullName: 'Ravi', relationship: 'FATHER' as const };
    expect(() => normaliseGuardians([mum, dad])).toThrow(); // two guardians, none primary
    expect(() => normaliseGuardians([{ ...mum, isPrimary: true }, { ...dad, isPrimary: true }])).toThrow();
    expect(normaliseGuardians([mum, { ...dad, isPrimary: true }]).map((g) => g.isPrimary)).toEqual([false, true]);
  });
});

describe('K-21 / K-28 dates', () => {
  it('K-21 start date window: 30 days back to 90 ahead', () => {
    expect(startDateInRange('2026-10-30', '2026-11-29')).toBe(true);
    expect(startDateInRange('2026-10-29', '2026-11-29')).toBe(false);
    expect(startDateInRange('2027-02-27', '2026-11-29')).toBe(true);
    expect(startDateInRange('2027-02-28', '2026-11-29')).toBe(false);
  });
  it('K-28 renewal starts the day after the previous end (plan S4: Fri 26 Feb 2027)', () => {
    expect(defaultRenewalStart('2027-02-25')).toBe('2027-02-26');
  });
});
