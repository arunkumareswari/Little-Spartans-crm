import { describe, expect, it } from 'vitest';
import { cleanSkills, maskTail, normaliseKyc, validAadhaar, validAccount, validCoachDob, validIfsc, validPan } from './coach-rules.js';

describe('C-05 coach age and skills', () => {
  it('needs a past date and at least 16 years', () => {
    expect(validCoachDob('2000-05-10', '2026-12-01')).toBe(true);
    expect(validCoachDob('2010-12-02', '2026-12-01')).toBe(false); // one day short of 16
    expect(validCoachDob('2010-12-01', '2026-12-01')).toBe(true); // turns 16 today
    expect(validCoachDob('2026-12-01', '2026-12-01')).toBe(false); // today
    expect(validCoachDob('2030-01-01', '2026-12-01')).toBe(false); // future
    expect(validCoachDob('not-a-date', '2026-12-01')).toBe(false);
  });

  it('cleans skills: trims, drops blanks and duplicates, caps at 20', () => {
    expect(cleanSkills([' Football ', 'football', '', 'Swimming  Basics'])).toEqual(['Football', 'Swimming Basics']);
    expect(cleanSkills(Array.from({ length: 30 }, (_, i) => `skill ${i}`))).toHaveLength(20);
  });
});

describe('C-09 KYC formats', () => {
  it('Aadhaar: 12 digits not starting with 0 or 1', () => {
    expect(validAadhaar('234567890123')).toBe(true);
    expect(validAadhaar('123456789012')).toBe(false);
    expect(validAadhaar('23456789012')).toBe(false);
  });
  it('PAN, IFSC and account number', () => {
    expect(validPan('ABCDE1234F')).toBe(true);
    expect(validPan('abcde1234f')).toBe(false); // normalised before it is checked
    expect(validIfsc('HDFC0001234')).toBe(true);
    expect(validIfsc('HDFC1001234')).toBe(false);
    expect(validAccount('123456789')).toBe(true);
    expect(validAccount('12345678')).toBe(false);
  });
  it('normaliseKyc cleans spaces and case, clears on null, and lists every problem by field', () => {
    const ok = normaliseKyc({ aadhaar: '2345 6789 0123', pan: ' abcde1234f ', ifsc: 'hdfc0001234', bankAccount: '1234-5678-90', bankName: ' HDFC ', accountHolder: null });
    expect(ok.problems).toEqual([]);
    expect(ok.values).toEqual({ aadhaar: '234567890123', pan: 'ABCDE1234F', ifsc: 'HDFC0001234', bankAccount: '1234567890', bankName: 'HDFC', accountHolder: null });
    const bad = normaliseKyc({ aadhaar: '12', pan: 'xx' });
    expect(bad.problems.map((p) => p.path)).toEqual(['aadhaar', 'pan']);
    expect(normaliseKyc({}).values).toEqual({}); // nothing sent, nothing touched
  });
});

describe('C-10 masking', () => {
  it('shows only the last four characters', () => {
    expect(maskTail('234567890123')).toBe('XXXXXXXX0123');
    expect(maskTail('ABCDE1234F')).toBe('XXXXXX234F');
    expect(maskTail('123')).toBe('XXX');
  });
});
