import { describe, expect, it } from 'vitest';
import { dueDates, NO_COMPENSATION } from './due-date.js';

// Half-Yearly from Tue 29 Dec 2026, Tue and Sat: the 48th class is Sat 12 Jun 2027, 2 extra weeks.
describe('plan due date', () => {
  const end = '2027-06-12';

  it('a kid who missed nothing is done with the last class', () => {
    expect(dueDates(end, 2, NO_COMPENSATION)).toEqual({ classesEnd: end, dueDate: end });
  });

  it('a missed class not yet made up keeps the plan open until the extra weeks are over', () => {
    expect(dueDates(end, 2, { pending: true, bookedDates: [] })).toEqual({ classesEnd: end, dueDate: '2027-06-26' });
  });

  it('make-up classes booked after the last class move the end to the last of them', () => {
    expect(dueDates(end, 2, { pending: false, bookedDates: ['2027-06-19', '2027-06-15'] })).toEqual({ classesEnd: '2027-06-19', dueDate: '2027-06-19' });
  });

  it('a make-up taken during the plan changes nothing', () => {
    expect(dueDates(end, 2, { pending: false, bookedDates: ['2027-03-02'] })).toEqual({ classesEnd: end, dueDate: end });
  });
});
