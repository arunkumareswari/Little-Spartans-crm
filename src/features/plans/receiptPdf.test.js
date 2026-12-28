import { jsPDF } from 'jspdf';
import { describe, expect, it } from 'vitest';
import { amountInWords, drawInvoice, drawReceipt, paymentContent, taxInside } from './receiptPdf';

const payment = {
  receiptNo: 'LS-RCPT-2627-0001', invoiceNo: '001/1226', company: 'VADR', paidOn: '2026-12-05', childName: 'Aarav', childCode: 'LS-KID-26001', parentName: 'Priya', parentPhone: '9840000000',
  programName: 'Movers', planName: 'Quarterly Plan', offerName: null, periodFrom: '2026-12', periodTo: '2027-02', method: 'UPI', reference: null, amountInr: 7500, discountInr: 0,
};
const paiseOf = (text) => Math.round(Number(text.replace(/[₹, ]/g, '')) * 100);

describe('taxInside', () => {
  it("gives the client's two examples", () => {
    expect(taxInside(7500)).toEqual({ base: 6355.93, cgst: 572.03, sgst: 572.03, roundOff: 0.01 });
    expect(taxInside(14500)).toEqual({ base: 12288.14, cgst: 1105.93, sgst: 1105.93, roundOff: 0 });
  });

  it('always adds up to the amount collected, with a round off of one paisa at most', () => {
    for (let total = 1; total <= 20000; total += 1) {
      const t = taxInside(total);
      expect(Math.abs(t.roundOff)).toBeLessThanOrEqual(0.01);
      expect(Math.round((t.base + t.cgst + t.sgst + t.roundOff) * 100)).toBe(total * 100);
    }
  });
});

describe('paymentContent', () => {
  it('VADR: an invoice with the tax inside the fee', () => {
    const c = paymentContent(payment);
    expect(c.company).toMatchObject({ name: 'VADR Active Learning', title: 'INVOICE', note: '' });
    expect(c.invoice.items).toEqual([{ title: 'Movers', note: 'Quarterly Plan   |   Dec 2026 – Feb 2027', amount: '₹6,355.93' }]);
    expect(c.totals).toEqual([['Amount', '₹6,355.93'], ['CGST (9%)', '₹572.03'], ['SGST (9%)', '₹572.03'], ['Round off', '₹0.01']]);
    expect(c.amount).toBe('₹7,500.00');
    expect(c.receipt.items[0].amount).toBe('₹7,500.00');
  });

  it('Active Kids: a bill of supply with the full amounts and no tax', () => {
    const c = paymentContent({ ...payment, company: 'ACTIVE_KIDS', amountInr: 8500, registrationFeeInr: 1000 });
    expect(c.company).toMatchObject({ name: 'Active Kids', title: 'BILL OF SUPPLY', note: 'Composition Taxable Person, not eligible to collect tax on supplies' });
    expect(c.invoice.items.map((i) => [i.title, i.amount])).toEqual([['Movers', '₹7,500.00'], ['Registration fee', '₹1,000.00']]);
    expect(c.totals).toEqual([]);
    expect(c.amount).toBe('₹8,500.00');
  });

  it.each(['VADR', 'ACTIVE_KIDS'])('%s: the lines less the discount add up, with a registration fee and an offer', (company) => {
    const c = paymentContent({ ...payment, company, amountInr: 7999, registrationFeeInr: 1000, discountInr: 501, offerName: 'Pongal' });
    const lines = c.invoice.items.reduce((sum, i) => sum + paiseOf(i.amount), 0) + paiseOf(c.invoice.discount.amount);
    expect(lines).toBe(paiseOf(c.totals[0]?.[1] || c.amount));
    expect(c.invoice.discount.title).toBe('Discount (Pongal)');
  });
});

describe('amountInWords', () => {
  it.each([
    [500, 'Five Hundred Rupees Only'],
    [13519, 'Thirteen Thousand Five Hundred Nineteen Rupees Only'],
    [100000, 'One Lakh Rupees Only'],
    [10000000, 'One Crore Rupees Only'],
  ])('%i', (n, expected) => expect(amountInWords(n)).toBe(expected));
});

describe('the two papers', () => {
  const long = 'A very long name that is much wider than the space it has on the paper for the parent';
  it.each([['receipt', drawReceipt], ['invoice', drawInvoice]])('the %s fits on one page for both companies, even with everything filled in', (_, draw) => {
    for (const company of ['VADR', 'ACTIVE_KIDS']) {
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
      draw(pdf, paymentContent({ ...payment, company, childName: long, parentName: long, programName: long, offerName: long, registrationFeeInr: 1000, discountInr: 500, reference: long }), null);
      expect(pdf.getNumberOfPages()).toBe(1);
    }
  });
});
