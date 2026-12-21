import { describe, expect, it } from 'vitest';
import { ageBandProblem, childAgeMonths } from './enquiryAdapter';

const teamers = { name: 'TEAMERS', minAgeMonths: 60, maxAgeMonths: 168 };

describe('enquiry age band', () => {
  it('works out the age from the date of birth, else from the years typed', () => {
    expect(childAgeMonths({ dob: '2022-12-22', childAge: '9' }, '2026-12-21')).toBe(47);
    expect(childAgeMonths({ dob: '', childAge: '4' }, '2026-12-21')).toBe(48);
    expect(childAgeMonths({ dob: '', childAge: '' }, '2026-12-21')).toBeNull();
  });

  it('flags a child outside the program band, the same way the server does', () => {
    expect(ageBandProblem(teamers, 48)).toBe('TEAMERS is for ages 5-14 years; this child is 4. Pick a program that fits to book a demo.');
    expect(ageBandProblem(teamers, 60)).toBeNull();
    expect(ageBandProblem(teamers, 168)).toMatch(/is for ages 5-14/); // the top of the band is not included
    expect(ageBandProblem(teamers, null)).toBeNull();
    expect(ageBandProblem(undefined, 48)).toBeNull();
  });
});
