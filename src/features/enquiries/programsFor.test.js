// The enquiry and demo forms offer only the programs that fit the kid's age at the chosen centre.
import { describe, expect, it } from 'vitest';
import { programsFor } from './enquiryAdapter';

const programs = [
  { name: 'Movers', minAgeMonths: 36, maxAgeMonths: 48, centerIds: ['kk', 'mp'] },
  { name: 'Gamers', minAgeMonths: 48, maxAgeMonths: 60, centerIds: ['kk'] },
  { name: 'Teamers', minAgeMonths: 48, maxAgeMonths: 72, centerIds: ['mp'] },
  { name: 'Anywhere', minAgeMonths: 48, maxAgeMonths: 180, centerIds: [] },
];
const names = (query) => programsFor(programs, query).map((p) => p.name);

describe('programsFor', () => {
  it('offers all until the age or centre is known, then only what fits both', () => {
    expect(names({ ageMonths: null, centerId: null })).toHaveLength(4);
    expect(names({ ageMonths: 54, centerId: null })).toEqual(['Gamers', 'Teamers', 'Anywhere']);
    expect(names({ ageMonths: null, centerId: 'kk' })).toEqual(['Movers', 'Gamers', 'Anywhere']);
    expect(names({ ageMonths: 54, centerId: 'kk' })).toEqual(['Gamers', 'Anywhere']);
  });
  it('keeps the program that is already chosen, so an old enquiry does not lose it', () => {
    expect(names({ ageMonths: 54, centerId: 'kk', chosen: 'Teamers' })).toEqual(['Gamers', 'Teamers', 'Anywhere']);
  });
});
