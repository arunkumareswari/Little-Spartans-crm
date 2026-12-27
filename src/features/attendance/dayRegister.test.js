import { expect, it } from 'vitest';
import { batchesOnDay, expectedOnDay } from './dayRegister';

it('lists a kid only on the days of a class of theirs, while the plan runs', () => {
  const schedules = [
    { batchId: 'a', date: '2026-12-28', status: 'Scheduled' },
    { batchId: 'b', date: '2026-12-28', status: 'Cancelled' },
    { batchId: 'a', date: '2027-01-01', status: 'Completed' },
  ];
  const kid = { batchId: 'a', planFrom: '2026-12-01', planTo: '2026-12-31' };
  const on = (student, date) => expectedOnDay(student, date, batchesOnDay(schedules, date));
  expect(on(kid, '2026-12-28')).toBe(true);
  expect(on(kid, '2026-12-26')).toBe(false); // no class
  expect(on(kid, '2027-01-01')).toBe(false); // the plan is over
  expect(on({ ...kid, batchId: 'b' }, '2026-12-28')).toBe(false); // the class was cancelled
  expect(on({ ...kid, planFrom: '2026-12-29' }, '2026-12-28')).toBe(false); // not joined yet
});

it('leaves out holidays, cancelled and moved classes', () => {
  const day = (batchId, status) => ({ batchId, status, date: '2026-12-28' });
  expect([...batchesOnDay([day('b1', 'Scheduled'), day('b2', 'Holiday'), day('b3', 'Cancelled'), day('b4', 'Rescheduled')], '2026-12-28')]).toEqual(['b1']);
});
