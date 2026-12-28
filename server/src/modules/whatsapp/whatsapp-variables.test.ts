import { describe, expect, it } from 'vitest';
import { academyFrom, AUTOMATION_SOURCES, buildValues, CAMPAIGN_SOURCES, cleanValue, mappingProblem, resolveParams, VARIABLES } from './whatsapp-variables.js';

const specs = (...sources: string[]) => sources.map((source) => ({ source }));
const payment = { amountInr: 123456, receiptNo: 'LS-RCPT-2627-0001', paidFor: null, periodFrom: '2026-12-01', periodTo: '2027-02-01', paidOn: '2026-12-05' };

describe('WhatsApp variables', () => {
  it('formats each kind of value', () => {
    expect(buildValues({
      parentName: ' Priya\n S ', kidNames: ['Arjun', 'Meera', 'Arjun', 'Kavin'], programs: ['Football'], batches: ['A', 'B', 'A'], locations: ['KK Nagar'],
      classDays: { daysOfWeek: [2, 4], startTime: '17:00' }, firstClass: '2026-12-01', payment, daysOverdue: 9, academy: { name: 'Little Spartans', phone: '' },
    })).toEqual({
      parent_name: 'Priya S', kid_name: 'Arjun, Meera and Kavin', program: 'Football', batch: 'A, B', location: 'KK Nagar', class_days: 'Tue, Thu 5:00 PM', first_class: '1 Dec',
      amount_paid: '1,23,456', receipt_no: 'LS-RCPT-2627-0001', paid_for: 'Fees', period: 'Dec 2026–Feb 2027', paid_on: '5 Dec', days_overdue: '9', academy_name: 'Little Spartans',
    });
  });

  it('missing data is reported by name, never sent as "", "-" or 0', () => {
    expect(resolveParams(specs('parent_name', 'amount_paid', 'due_date', 'days_overdue'), buildValues({ parentName: '-', kidNames: ['Arjun'] }))).toEqual({
      ok: false, missing: ['Parent name', 'Amount paid', 'Due date', 'Days overdue'],
    });
    for (const blank of ['', '  ', '-', ' – ', null, undefined]) expect(cleanValue(blank)).toBe('');
    expect(resolveParams([{ source: 'custom', text: ' - ' }], {})).toEqual({ ok: false, missing: ['Custom text'] });
    expect(resolveParams(specs('no_such_key'), {})).toEqual({ ok: false, missing: ['no_such_key'] });
  });

  it('a payment that really was 0 still says 0', () => {
    expect(resolveParams(specs('amount_paid'), buildValues({ payment: { ...payment, amountInr: 0 } }))).toEqual({ ok: true, params: ['0'] });
  });

  it('due date: one date for siblings due together, both when they differ, none when one kid has no date', () => {
    expect(buildValues({ dueDates: ['2027-01-01', '2027-01-01'] }).due_date).toBe('1 Jan');
    expect(buildValues({ dueDates: ['2027-01-01', '2027-02-01'] }).due_date).toBe('1 Jan and 1 Feb');
    expect(buildValues({ dueDates: ['2027-01-01', null] }).due_date).toBeUndefined();
    expect(buildValues({ dueDates: [] }).due_date).toBeUndefined();
  });

  it('due amount is off everywhere: not offered, refused when saved, never filled in', () => {
    expect([CAMPAIGN_SOURCES, ...Object.values(AUTOMATION_SOURCES)].flat()).not.toContain('due_amount');
    expect(mappingProblem(specs('due_amount'), ['due_amount'])).toBe(VARIABLES.due_amount.off);
    expect(resolveParams(specs('due_amount'), { due_amount: '3,000' })).toEqual({ ok: false, missing: ['Due amount'] });
  });

  it('a mapping may only use what its message knows', () => {
    expect(mappingProblem(specs('receipt_no'), CAMPAIGN_SOURCES)).toBe('"Receipt number" cannot be used in this message.');
    expect(mappingProblem([{ source: 'custom', text: '' }], CAMPAIGN_SOURCES)).toBe('Fill in the custom text.');
    expect(mappingProblem(specs(...AUTOMATION_SOURCES.PAYMENT_RECEIPT.filter((s) => s !== 'custom')), AUTOMATION_SOURCES.PAYMENT_RECEIPT)).toBeNull();
  });

  it('academy details come from the saved profile, and a missing one is just missing', () => {
    expect(academyFrom('{"name":"Little Spartans","phone":"+91 1"}')).toEqual({ name: 'Little Spartans', phone: '+91 1' });
    expect(academyFrom(null)).toBeUndefined();
    expect(academyFrom('not json')).toBeUndefined();
  });
});

describe('demo date', () => {
  it('names the weekday, Sunday too', () => {
    const on = (date: string) => buildValues({ demo: { date, startTime: '13:00' } }).demo_date;
    expect([on('2026-12-29'), on('2027-01-02'), on('2027-01-03')]).toEqual(['Tue 29 Dec', 'Sat 2 Jan', 'Sun 3 Jan']);
  });
});
