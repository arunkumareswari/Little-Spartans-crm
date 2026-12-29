import { describe, expect, it } from 'vitest';
import { ageInMonths, formatAge, inAgeBand, validDob } from './age.js';
import { firstOpenDay, isCounted, projectCountedDates, sessionsLeft, sessionsUsed, type BatchRuleView, type CalendarSession } from './enrolment-calendar.js';
import { flagsOf, isEndingSoon, phaseOf, pickCurrent } from './enrolment-phase.js';
import { formatKidCode, kidSequenceName, kidYear } from './kid-code.js';
import type { HolidayView } from '../scheduling/calendar.js';

describe('K-01 kid code', () => {
  it('is LS-KID-<yy><number>: pads to 3 digits and grows after 999', () => {
    expect(formatKidCode(2026, 1)).toBe('LS-KID-26001');
    expect(formatKidCode(2027, 42)).toBe('LS-KID-27042');
    expect(formatKidCode(2026, 999)).toBe('LS-KID-26999');
    expect(formatKidCode(2026, 1000)).toBe('LS-KID-261000');
  });
  it('uses the IST year (31 Dec 20:00 UTC is already 1 Jan in Chennai)', () => {
    expect(kidYear(new Date('2026-12-31T20:00:00Z'))).toBe(2027);
    expect(kidSequenceName(2027)).toBe('kid:2027');
  });
});

describe('K-02 / K-23 age', () => {
  it('counts whole months (plan S1: 2022-03-10 is 56 months on 2026-12-01; S2: 2021-06-15 is 65)', () => {
    expect(ageInMonths('2022-03-10', '2026-12-01')).toBe(56);
    expect(ageInMonths('2021-06-15', '2026-12-01')).toBe(65);
    expect(ageInMonths('2022-08-01', '2026-12-01')).toBe(52);
    expect(ageInMonths('2022-03-10', '2026-12-10')).toBe(57);
  });
  it('K-23 band is min inclusive, max exclusive', () => {
    const gamers = { minAgeMonths: 42, maxAgeMonths: 60 };
    expect(inAgeBand(41, gamers)).toBe(false);
    expect(inAgeBand(42, gamers)).toBe(true);
    expect(inAgeBand(59, gamers)).toBe(true);
    expect(inAgeBand(60, gamers)).toBe(false);
  });
  it('K-02 dob must be in the past and under 15 years', () => {
    expect(validDob('2026-11-29', '2026-11-29')).toBe(false);
    expect(validDob('2022-03-10', '2026-11-29')).toBe(true);
    expect(validDob('2011-11-30', '2026-11-29')).toBe(true);
    expect(validDob('2011-11-29', '2026-11-29')).toBe(false);
  });
  it('formats ages for people', () => {
    expect(formatAge(56)).toBe('4 y 8 m');
    expect(formatAge(48)).toBe('4 y');
    expect(formatAge(11)).toBe('11 m');
  });
});

const rule: BatchRuleView = { id: 'b1', centerId: 'c1', daysOfWeek: [2, 4], validFrom: '2026-12-01', validTo: null };
const holiday = (date: string): HolidayView => ({ id: `h-${date}`, scope: 'GLOBAL', centerId: null, batchId: null, dateFrom: date, dateTo: date, createdAt: new Date('2026-11-01') });
const sess = (sessionDate: string, status: CalendarSession['status'], compCreditGranted = false): CalendarSession => ({ sessionDate, status, compCreditGranted });

describe('K-30..K-32 end date from the batch calendar', () => {
  it('K-32 projects 24 Tue/Thu sessions from Tue 1 Dec 2026 past the two Thursday holidays: ends Thu 25 Feb 2027 (plan S1)', () => {
    const dates = projectCountedDates(rule, [], [holiday('2026-12-24'), holiday('2026-12-31')], '2026-12-01', 24);
    expect(dates).toHaveLength(24);
    expect(dates[0]).toBe('2026-12-01');
    expect(dates.at(-1)).toBe('2027-02-25');
  });
  it('without the holidays the same term would end Thu 18 Feb 2027', () => {
    expect(projectCountedDates(rule, [], [], '2026-12-01', 24).at(-1)).toBe('2027-02-18');
  });
  it('a holiday on Tue 5 Jan 2027 pushes the end to Tue 2 Mar 2027 (plan S3)', () => {
    const dates = projectCountedDates(rule, [], [holiday('2026-12-24'), holiday('2026-12-31'), holiday('2027-01-05')], '2026-12-01', 24);
    expect(dates.at(-1)).toBe('2027-03-02');
  });
  it('K-31 generated sessions win over the rule: holiday, moved and un-credited cancelled do not count', () => {
    const sessions = [sess('2026-12-01', 'SCHEDULED'), sess('2026-12-03', 'HOLIDAY'), sess('2026-12-08', 'CANCELLED'), sess('2026-12-10', 'CANCELLED', true), sess('2026-12-15', 'RESCHEDULED'), sess('2026-12-16', 'SCHEDULED')];
    expect(projectCountedDates(rule, sessions, [], '2026-12-01', 4)).toEqual(['2026-12-01', '2026-12-10', '2026-12-16', '2026-12-17']);
  });
  it('K-31 isCounted', () => {
    expect(isCounted({ status: 'COMPLETED', compCreditGranted: false })).toBe(true);
    expect(isCounted({ status: 'CANCELLED', compCreditGranted: true })).toBe(true);
    expect(isCounted({ status: 'CANCELLED', compCreditGranted: false })).toBe(false);
    expect(isCounted({ status: 'RESCHEDULED', compCreditGranted: false })).toBe(false);
    expect(isCounted({ status: 'HOLIDAY', compCreditGranted: false })).toBe(false);
  });
  it('stops at validTo, so a short result means the batch ends too soon', () => {
    expect(projectCountedDates({ ...rule, validTo: '2026-12-10' }, [], [], '2026-12-01', 24)).toEqual(['2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10']);
  });
  it('K-30 sessions used: earlier days, plus today once the class has ended', () => {
    const dates = ['2026-12-01', '2026-12-03', '2026-12-08'];
    expect(sessionsUsed(dates, '2026-12-03', '17:30', '18:00')).toBe(1);
    expect(sessionsUsed(dates, '2026-12-03', '18:00', '18:00')).toBe(2);
    expect(sessionsUsed(dates, '2026-12-09', '09:00', '18:00')).toBe(3);
    expect(sessionsLeft(2, 5)).toBe(0);
  });
});

describe('K-40..K-43 phase, current enrolment and flags', () => {
  const e = (over: Partial<Parameters<typeof phaseOf>[0]> = {}) => ({ status: 'ACTIVE' as const, firstSessionDate: '2026-12-01', endDate: '2027-02-25', ...over });
  it('K-40 phase', () => {
    expect(phaseOf(e(), '2026-11-30')).toBe('UPCOMING');
    expect(phaseOf(e(), '2026-12-01')).toBe('RUNNING');
    expect(phaseOf(e(), '2027-02-25')).toBe('RUNNING');
    expect(phaseOf(e(), '2027-02-26')).toBe('ENDED');
    expect(phaseOf(e({ status: 'WITHDRAWN' }), '2026-12-05')).toBe('WITHDRAWN');
  });
  it('K-41 ending soon is within 14 days, running only', () => {
    expect(isEndingSoon(e(), '2027-02-11')).toBe(true);
    expect(isEndingSoon(e(), '2027-02-10')).toBe(false);
    expect(isEndingSoon(e(), '2027-03-01')).toBe(false);
  });
  it('K-43 running beats upcoming beats ended', () => {
    const old = { ...e({ firstSessionDate: '2026-01-05', endDate: '2026-03-30' }), startDate: '2026-01-05' };
    const next = { ...e({ firstSessionDate: '2027-03-02', endDate: '2027-05-30' }), startDate: '2027-02-26' };
    const now = { ...e(), startDate: '2026-12-01' };
    expect(pickCurrent([old, next, now], '2027-02-20')).toBe(now);
    expect(pickCurrent([old, next], '2027-02-20')).toBe(next);
    expect(pickCurrent([old], '2027-02-20')).toBe(old);
    expect(pickCurrent([], '2027-02-20')).toBeNull();
  });
  it('K-42 flags', () => {
    const program = { minAgeMonths: 42, maxAgeMonths: 60 };
    const current = { ...e(), termNo: 2, ageBandOverrideReason: null, program };
    expect(flagsOf({ specialNeeds: true, dob: '2022-03-10', current }, '2027-02-20')).toEqual(['specialNeeds', 'reEnrolled', 'endingSoon']);
    expect(flagsOf({ specialNeeds: false, dob: '2021-06-15', current: { ...current, termNo: 1 } }, '2026-12-05')).toEqual(['outsideAgeBand']);
    expect(flagsOf({ specialNeeds: false, dob: '2022-03-10', current: { ...current, termNo: 1, ageBandOverrideReason: 'Coach assessed' } }, '2026-12-05')).toEqual(['outsideAgeBand']);
    expect(flagsOf({ specialNeeds: false, dob: '2018-01-01', current: { ...current, termNo: 1, endDate: '2026-12-10', firstSessionDate: '2026-11-01' } }, '2027-01-05')).toEqual([]);
    expect(flagsOf({ specialNeeds: false, dob: '2022-03-10', current: null }, '2026-12-05')).toEqual([]);
  });
});

describe('a pack that starts today', () => {
  it('counts today while the class is not over, and starts tomorrow once it is', () => {
    expect(firstOpenDay('2026-12-29', '2026-12-29', '16:00', '17:30')).toBe('2026-12-29');
    expect(firstOpenDay('2026-12-29', '2026-12-29', '17:30', '17:30')).toBe('2026-12-30');
  });
  it('leaves any other start date as it is', () => {
    expect(firstOpenDay('2026-12-22', '2026-12-29', '21:00', '17:30')).toBe('2026-12-22');
    expect(firstOpenDay('2027-01-02', '2026-12-29', '21:00', '17:30')).toBe('2027-01-02');
  });
});
