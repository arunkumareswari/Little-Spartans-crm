import { describe, expect, it } from 'vitest';
import { receiptHeader, receiptRows } from './receiptPdf';

const payment = { receiptNo: 'LS-RCPT-2627-0001', paidOn: '2026-12-05', childName: 'Aarav', childCode: 'LS-KID-26001', programName: 'Movers', planName: 'Monthly Plan', offerName: null, periodFrom: '2026-12-01', periodTo: '2026-12-31', method: 'UPI', amountInr: 3000 };

describe('receiptRows', () => {
  it('lists the receipt details, the amount in Rs, and leaves empty rows out', () => {
    const rows = Object.fromEntries(receiptRows({ ...payment, programName: null }));
    expect(rows['Receipt no']).toBe('LS-RCPT-2627-0001');
    expect(rows.Kid).toBe('Aarav (LS-KID-26001)');
    expect(rows['Amount paid']).toBe('Rs. 3,000');
    expect(rows.Plan).toBe('Monthly Plan');
    expect('Program' in rows).toBe(false);
  });
});

describe('receiptHeader', () => {
  it('uses the name and contact saved in Settings, and works before any are saved', () => {
    expect(receiptHeader({ name: 'Spartans Anna Nagar', phone: '98400 00000', email: 'desk@academy.test' })).toEqual({ name: 'Spartans Anna Nagar', contact: '98400 00000  |  desk@academy.test' });
    expect(receiptHeader(null)).toEqual({ name: 'Little Spartans', contact: '' });
  });
});
