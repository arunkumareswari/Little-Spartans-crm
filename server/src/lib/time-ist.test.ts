import { describe, expect, it } from 'vitest';
import { addDays, dateToIso, eachDate, isoToDate, isoWeekday, istDateTimeToUtc, todayIst, weekdayLabel } from './time-ist.js';

describe('time-ist (Asia/Kolkata, UTC+05:30, no DST)', () => {
  it('todayIst converts an instant to the IST calendar date', () => {
    expect(todayIst(new Date('2026-12-01T04:30:00Z'))).toBe('2026-12-01'); // 10:00 IST
    expect(todayIst(new Date('2026-12-01T18:29:59Z'))).toBe('2026-12-01'); // 23:59:59 IST
    expect(todayIst(new Date('2026-12-01T18:30:00Z'))).toBe('2026-12-02'); // 00:00 IST next day
    expect(todayIst(new Date('2026-12-31T20:00:00Z'))).toBe('2027-01-01'); // year rollover
  });

  it('istDateTimeToUtc builds the UTC instant for an IST wall-clock time', () => {
    expect(istDateTimeToUtc('2026-12-01', '16:00').toISOString()).toBe('2026-12-01T10:30:00.000Z');
    expect(istDateTimeToUtc('2026-12-01', '00:15').toISOString()).toBe('2026-11-30T18:45:00.000Z'); // previous UTC day
    expect(istDateTimeToUtc('2026-12-01', '23:59').toISOString()).toBe('2026-12-01T18:29:00.000Z');
  });

  it('isoWeekday: Monday = 1 … Sunday = 7', () => {
    expect(isoWeekday('2026-12-01')).toBe(2); // Tuesday
    expect(isoWeekday('2026-12-06')).toBe(7); // Sunday
    expect(isoWeekday('2026-12-07')).toBe(1); // Monday
  });

  it('addDays handles month, year and leap-year boundaries', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-12-01', 56)).toBe('2027-01-26');
  });

  it('eachDate is inclusive and empty when from > to', () => {
    expect(eachDate('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(eachDate('2026-12-01', '2026-12-01')).toEqual(['2026-12-01']);
    expect(eachDate('2026-12-02', '2026-12-01')).toEqual([]);
  });

  it('round-trips between ISO strings and Date (the @db.Date representation)', () => {
    const date = isoToDate('2026-12-24');
    expect(date.toISOString()).toBe('2026-12-24T00:00:00.000Z');
    expect(dateToIso(date)).toBe('2026-12-24');
  });

  it('rejects malformed input', () => {
    expect(() => isoToDate('2026-13-01')).toThrow();
    expect(() => isoToDate('2026-02-30')).toThrow();
    expect(() => isoToDate('01/12/2026')).toThrow();
    expect(() => istDateTimeToUtc('2026-12-01', '24:00')).toThrow();
  });

  it('weekdayLabel gives short names', () => {
    expect(weekdayLabel(2)).toBe('Tue');
    expect(weekdayLabel(7)).toBe('Sun');
  });
});
