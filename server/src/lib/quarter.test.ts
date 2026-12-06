import { describe, expect, it } from 'vitest';
import { periodOf, quarterRange } from './quarter.js';

describe('quarter', () => {
  it('gives the first and last day, leap years included', () => {
    expect(quarterRange('2026-Q4')).toEqual({ start: '2026-10-01', end: '2026-12-31' });
    expect(quarterRange('2026-Q1')).toEqual({ start: '2026-01-01', end: '2026-03-31' });
    expect(quarterRange('2028-Q2')).toEqual({ start: '2028-04-01', end: '2028-06-30' });
  });
  it('finds the quarter of a date', () => {
    expect(periodOf('2026-12-01')).toBe('2026-Q4');
    expect(periodOf('2027-01-01')).toBe('2027-Q1');
    expect(periodOf('2026-06-30')).toBe('2026-Q2');
  });
  it('refuses a bad label', () => {
    expect(() => quarterRange('2026-Q5')).toThrow();
  });
});
