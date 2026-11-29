import { describe, expect, it } from 'vitest';
import {
  addDays, daysLabel, formatClock, formatClockRange, defaultBatchName, formatDateShort, formatTime, formatTimeRange, formatWeekRange, groupByDate, mondayOf, todayIst, weekDates,
} from './dates';

describe('IST dates', () => {
  it('todayIst follows the IST calendar, not the browser time zone', () => {
    expect(todayIst(new Date('2026-12-01T04:30:00Z'))).toBe('2026-12-01');
    expect(todayIst(new Date('2026-12-01T18:29:00Z'))).toBe('2026-12-01');
    expect(todayIst(new Date('2026-12-01T18:30:00Z'))).toBe('2026-12-02');
  });

  it('addDays crosses month and year boundaries', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('mondayOf gives the Monday of the ISO week (Sunday belongs to the week before)', () => {
    expect(mondayOf('2026-12-01')).toBe('2026-11-30'); // Tue
    expect(mondayOf('2026-11-30')).toBe('2026-11-30'); // Mon
    expect(mondayOf('2026-12-06')).toBe('2026-11-30'); // Sun
    expect(mondayOf('2026-12-07')).toBe('2026-12-07');
  });

  it('weekDates returns seven consecutive days from Monday', () => {
    expect(weekDates('2026-11-30')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  });
});

describe('formatting', () => {
  it('formats times in IST whatever the browser zone', () => {
    expect(formatTime('2026-12-01T04:30:00.000Z')).toMatch(/^10:00\s?am$/i);
    expect(formatTime('2026-12-01T10:30:00.000Z')).toMatch(/^4:00\s?pm$/i);
    expect(formatTimeRange('2026-12-01T10:30:00.000Z', '2026-12-01T11:30:00.000Z')).toMatch(/4:00.*5:00\s?pm/i);
  });

  it('formats a calendar date without shifting it', () => {
    expect(formatDateShort('2026-12-01')).toMatch(/Tue.*1 Dec/);
    expect(formatDateShort('2026-12-31')).toMatch(/Thu.*31 Dec/);
  });

  it('formats week ranges across months and years', () => {
    expect(formatWeekRange('2026-12-07')).toMatch(/7 Dec.*13 Dec 2026/);
    expect(formatWeekRange('2026-11-30')).toMatch(/30 Nov.*6 Dec 2026/);
    expect(formatWeekRange('2026-12-28')).toMatch(/28 Dec 2026.*3 Jan 2027/);
  });

  it('names days and default batches like the server does', () => {
    expect(daysLabel([4, 2])).toBe('Tue/Thu');
    expect(defaultBatchName('Multi-Sports Movers', [4, 2], '16:00')).toBe('Multi-Sports Movers · Tue/Thu 16:00');
  });

  it('groups items by session date, keeping order', () => {
    const items = [{ sessionDate: '2026-12-01', id: 'a' }, { sessionDate: '2026-12-03', id: 'b' }, { sessionDate: '2026-12-01', id: 'c' }];
    const grouped = groupByDate(items);
    expect(grouped.get('2026-12-01')!.map((i) => i.id)).toEqual(['a', 'c']);
    expect(grouped.get('2026-12-02')).toBeUndefined();
  });
});

describe('wall-clock formatting (batch times)', () => {
  it('shows HH:mm as a 12-hour time without any time-zone shift', () => {
    expect(formatClock('16:00')).toMatch(/^4:00\s?pm$/i);
    expect(formatClock('09:30')).toMatch(/^9:30\s?am$/i);
    expect(formatClockRange('16:00', '17:00')).toMatch(/^4:00 – 5:00\s?pm$/i);
    expect(formatClockRange('11:30', '12:30')).toMatch(/11:30\s?am – 12:30\s?pm/i);
  });
});
