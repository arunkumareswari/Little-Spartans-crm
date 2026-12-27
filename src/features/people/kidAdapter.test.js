// The status the Students page shows is derived from the current enrolment's phase (K-40), never stored.
import { describe, expect, it } from 'vitest';
import { NOT_ENROLLED, toUiStudent, splitBatchName } from './kidAdapter';

const row = (phase) => ({
  id: 'k1', code: 'LS-2026-0001', firstName: 'Asha', lastName: null, gender: 'FEMALE', ageMonths: 84, specialNeeds: false, flags: [],
  primaryGuardian: null,
  current: phase && { id: 'e1', phase, version: 1, sessionsTotal: 12, sessionsLeft: 6, startDate: '2026-11-01', endDate: '2027-01-30',
    program: { id: 'p1', name: 'Multi-Sport' }, center: { id: 'c1', name: 'Riverside Arena' }, batch: { id: 'b1', name: 'Sunrise Squad' } },
});

describe('toUiStudent status', () => {
  it('no current enrolment: Not enrolled (never Active)', () => {
    expect(toUiStudent(row(null)).status).toBe(NOT_ENROLLED);
    expect(NOT_ENROLLED).toBe('Not enrolled');
  });
  it.each([['RUNNING', 'Active'], ['UPCOMING', 'Active'], ['ENDED', 'Ended'], ['WITHDRAWN', 'Withdrawn']])('%s shows %s', (phase, status) => {
    expect(toUiStudent(row(phase)).status).toBe(status);
  });
});

describe('splitBatchName', () => {
  it.each([
    ['Gamers Mon/Fri', [1, 5], 'Gamers', 'Mon/Fri'],
    ['Strikers Juniors Mon/Wed/Fri', [1, 3, 5], 'Strikers Juniors', 'Mon/Wed/Fri'],
    ['Graspers Saturday', [6], 'Graspers', 'Sat'],
    ['Sunrise Squad', [1, 3], 'Sunrise Squad', 'Mon/Wed'],
    ['Gamers Mon/Fri', [2, 4], 'Gamers Mon/Fri', 'Tue/Thu'], // the name is out of date: nothing is hidden
    ['Mon/Fri', [1, 5], 'Mon/Fri', 'Mon/Fri'],
    ['Gamers Mon/Fri', undefined, 'Gamers Mon/Fri', ''],
  ])('%s on %j', (name, days, shown, box) => {
    expect(splitBatchName(name, days)).toEqual({ name: shown, days: box });
  });
});
