import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../core/errors.js';
import {
  addMinutesToTime,
  validateTimes,
  matchesRule,
  coveringHoliday,
  defaultBatchName,
  generationWindow,
  holidayCovers,
  normaliseBatchShape,
  occurrences,
  type HolidayView,
} from './calendar.js';

// 2026-12-01 04:30Z = Tue 1 Dec 2026, 10:00 IST (plan §10)
const NOW = new Date('2026-12-01T04:30:00Z');
const TODAY = '2026-12-01';

const shape = (over: Partial<Parameters<typeof normaliseBatchShape>[0]> = {}) => ({
  daysOfWeek: [4, 2], startTime: '16:00', endTime: '17:00', capacity: 12, validFrom: '2026-12-01', validTo: null as string | null, ...over,
});

const holiday = (over: Partial<HolidayView> = {}): HolidayView => ({
  id: 'h1', scope: 'GLOBAL', centerId: null, batchId: null, dateFrom: '2026-12-23', dateTo: '2026-12-24', createdAt: new Date('2026-11-01'), ...over,
});

const expectField = (fn: () => unknown, path: string) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ValidationError);
    expect((e as ValidationError).details).toEqual(expect.arrayContaining([expect.objectContaining({ path })]));
    return;
  }
  throw new Error(`expected a validation error on "${path}"`);
};

describe('S-01 days of week', () => {
  it('sorts and de-duplicates', () => {
    expect(normaliseBatchShape(shape({ daysOfWeek: [4, 2, 4] })).daysOfWeek).toEqual([2, 4]);
  });
  it.each([[[]], [[0]], [[8]], [[2.5]]])('rejects %j', (days) => {
    expectField(() => normaliseBatchShape(shape({ daysOfWeek: days as number[] })), 'daysOfWeek');
  });
});

describe('S-02 times', () => {
  it.each([['9:00'], ['24:00'], ['16:60'], ['abc']])('rejects start time %s', (t) => {
    expectField(() => normaliseBatchShape(shape({ startTime: t })), 'startTime');
  });
  it('end must be after start', () => {
    expectField(() => normaliseBatchShape(shape({ startTime: '17:00', endTime: '16:00' })), 'endTime');
    expectField(() => normaliseBatchShape(shape({ startTime: '17:00', endTime: '17:00' })), 'endTime');
  });
  it('duration must be 30 to 180 minutes', () => {
    expectField(() => normaliseBatchShape(shape({ startTime: '16:00', endTime: '16:29' })), 'endTime');
    expectField(() => normaliseBatchShape(shape({ startTime: '16:00', endTime: '19:01' })), 'endTime');
    expect(() => normaliseBatchShape(shape({ startTime: '16:00', endTime: '16:30' }))).not.toThrow();
    expect(() => normaliseBatchShape(shape({ startTime: '16:00', endTime: '19:00' }))).not.toThrow();
  });
});

describe('S-03 capacity', () => {
  it.each([[0], [41], [-1], [2.5]])('rejects %s', (c) => expectField(() => normaliseBatchShape(shape({ capacity: c })), 'capacity'));
  it.each([[1], [40]])('accepts %s', (c) => expect(() => normaliseBatchShape(shape({ capacity: c }))).not.toThrow());
});

describe('S-04 validity', () => {
  it('validTo cannot be before validFrom; same day is fine; past validFrom is fine', () => {
    expectField(() => normaliseBatchShape(shape({ validTo: '2026-11-30' })), 'validTo');
    expect(() => normaliseBatchShape(shape({ validTo: '2026-12-01' }))).not.toThrow();
    expect(() => normaliseBatchShape(shape({ validFrom: '2025-06-01' }))).not.toThrow();
  });
  it('rejects impossible dates', () => {
    expectField(() => normaliseBatchShape(shape({ validFrom: '2026-02-30' })), 'validFrom');
  });
});

describe('S-06 default batch name', () => {
  it('joins weekdays with / and appends the start time', () => {
    expect(defaultBatchName('Multi-Sports Movers', [4, 2], '16:00')).toBe('Multi-Sports Movers · Tue/Thu 16:00');
    expect(defaultBatchName('Little Yogis (Yoga)', [6, 7], '09:30')).toBe('Little Yogis (Yoga) · Sat/Sun 09:30');
  });
});

describe('S-20 generation window', () => {
  it('starts today and ends 56 days out for an open-ended batch', () => {
    expect(generationWindow({ validFrom: '2026-12-01', validTo: null, generatedThrough: null }, TODAY)).toEqual({ from: '2026-12-01', to: '2027-01-26' });
  });
  it('never starts before validFrom and never ends after validTo', () => {
    expect(generationWindow({ validFrom: '2026-12-10', validTo: '2026-12-20', generatedThrough: null }, TODAY)).toEqual({ from: '2026-12-10', to: '2026-12-20' });
  });
  it('continues after generatedThrough', () => {
    expect(generationWindow({ validFrom: '2026-12-01', validTo: null, generatedThrough: '2027-01-10' }, TODAY)).toEqual({ from: '2027-01-11', to: '2027-01-26' });
  });
  it('is empty when everything is already generated or the batch ended', () => {
    expect(generationWindow({ validFrom: '2026-12-01', validTo: null, generatedThrough: '2027-01-26' }, TODAY)).toBeNull();
    expect(generationWindow({ validFrom: '2026-01-01', validTo: '2026-11-30', generatedThrough: null }, TODAY)).toBeNull();
  });
});

describe('S-21 / S-22 occurrences', () => {
  const rule = { daysOfWeek: [2, 4], startTime: '16:00', endTime: '17:00' };

  it('A1: Tue/Thu from today to the horizon gives 17 sessions (1 Dec → 26 Jan)', () => {
    const list = occurrences(rule, { from: '2026-12-01', to: '2027-01-26' }, null);
    expect(list).toHaveLength(17);
    expect(list[0]).toMatchObject({ date: '2026-12-01', startAt: new Date('2026-12-01T10:30:00Z'), endAt: new Date('2026-12-01T11:30:00Z') });
    expect(list.at(-1)!.date).toBe('2027-01-26');
  });

  it('S-22: skips occurrences that have already started when a cut-off is given', () => {
    // A2: Mon/Tue 09:00 batch created Tue 10:00 IST → today's 09:00 is gone, first is Mon 7 Dec
    const list = occurrences({ daysOfWeek: [1, 2], startTime: '09:00', endTime: '10:00' }, { from: '2026-12-01', to: '2026-12-08' }, NOW);
    expect(list.map((o) => o.date)).toEqual(['2026-12-07', '2026-12-08']);
  });

  it('S-22: a session starting later today is kept', () => {
    expect(occurrences(rule, { from: '2026-12-01', to: '2026-12-01' }, NOW).map((o) => o.date)).toEqual(['2026-12-01']);
  });
});

describe('S-40 / S-23 holiday coverage and precedence', () => {
  const session = { date: '2026-12-24', batchId: 'b1', centerId: 'c1' };

  it('covers by inclusive date range', () => {
    expect(holidayCovers(holiday(), { ...session, date: '2026-12-23' })).toBe(true);
    expect(holidayCovers(holiday(), session)).toBe(true);
    expect(holidayCovers(holiday(), { ...session, date: '2026-12-22' })).toBe(false);
    expect(holidayCovers(holiday(), { ...session, date: '2026-12-25' })).toBe(false);
  });

  it('respects scope', () => {
    expect(holidayCovers(holiday({ scope: 'CENTER', centerId: 'c1' }), session)).toBe(true);
    expect(holidayCovers(holiday({ scope: 'CENTER', centerId: 'c2' }), session)).toBe(false);
    expect(holidayCovers(holiday({ scope: 'BATCH', batchId: 'b1' }), session)).toBe(true);
    expect(holidayCovers(holiday({ scope: 'BATCH', batchId: 'b2' }), session)).toBe(false);
  });

  it('precedence: BATCH > CENTER > GLOBAL, then earliest created', () => {
    const global = holiday({ id: 'g' });
    const center = holiday({ id: 'c', scope: 'CENTER', centerId: 'c1' });
    const batch = holiday({ id: 'b', scope: 'BATCH', batchId: 'b1' });
    expect(coveringHoliday([global, center, batch], session)?.id).toBe('b');
    expect(coveringHoliday([global, center], session)?.id).toBe('c');
    expect(coveringHoliday([global], session)?.id).toBe('g');
    const later = holiday({ id: 'g2', createdAt: new Date('2026-11-15') });
    expect(coveringHoliday([later, global], session)?.id).toBe('g');
    expect(coveringHoliday([holiday({ dateFrom: '2027-01-01', dateTo: '2027-01-02' })], session)).toBeNull();
  });
});

describe('matchesRule (S-31 / S-32)', () => {
  const rule = { daysOfWeek: [1, 3], validFrom: '2026-12-01', validTo: '2026-12-31' };
  it('matches weekday and validity range only', () => {
    expect(matchesRule(rule, '2026-12-02')).toBe(true); // Wed
    expect(matchesRule(rule, '2026-12-03')).toBe(false); // Thu
    expect(matchesRule(rule, '2026-11-30')).toBe(false); // Mon but before validFrom
    expect(matchesRule(rule, '2027-01-04')).toBe(false); // Mon but after validTo
    expect(matchesRule({ ...rule, validTo: null }, '2027-01-04')).toBe(true);
  });
});

describe('validateTimes / addMinutesToTime (shared by rescheduling)', () => {
  it('returns no problems for a valid pair and field problems otherwise', () => {
    expect(validateTimes('16:00', '17:00')).toEqual([]);
    expect(validateTimes('16:00', '16:10')).toEqual([expect.objectContaining({ path: 'endTime' })]);
    expect(validateTimes('x', '17:00')).toEqual([expect.objectContaining({ path: 'startTime' })]);
  });
  it('adds minutes and refuses to cross midnight', () => {
    expect(addMinutesToTime('16:00', 60)).toBe('17:00');
    expect(addMinutesToTime('09:05', 55)).toBe('10:00');
    expect(addMinutesToTime('23:30', 60)).toBeNull();
  });
});
