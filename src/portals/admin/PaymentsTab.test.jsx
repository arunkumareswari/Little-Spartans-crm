// Payments screen: lists what the front desk recorded, adds a payment with plan + offer, voids with a reason.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PaymentsTab from './PaymentsTab';
import * as papers from '../../features/plans/receiptPdf';
import * as paymentsApi from '../../services/payments';
import * as plansApi from '../../services/membershipPlans';
import * as offersApi from '../../services/offers';
import * as catalogue from '../../services/catalogue';

vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: vi.fn() }) }));
vi.mock('../../services/payments');
vi.mock('../../services/membershipPlans');
vi.mock('../../features/plans/receiptPdf', () => ({ downloadReceipt: vi.fn(), downloadInvoice: vi.fn() }));
vi.mock('../../services/offers');
vi.mock('../../services/catalogue');

const payment = (over = {}) => ({
  id: 'pay1', receiptNo: 'LS-RCPT-2627-0001', invoiceNo: '001/1226', company: 'VADR', centerName: 'KK Nagar', registrationFeeInr: 0, childId: 'k1', childCode: 'LS-KID-26001', childName: 'Aarav', programId: 'pr1', programName: 'Movers',
  planId: 'p1', planName: 'Monthly Plan', offerId: null, offerName: null, periodFrom: '2026-12', periodTo: '2026-12', amountInr: 3000, discountInr: 0,
  method: 'UPI', reference: 'UTR123', paidOn: '2026-12-01', notes: null, status: 'PAID', voidReason: null, ...over,
});

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><PaymentsTab /></QueryClientProvider>);
}

beforeEach(() => {
  // The figures below are for December 2026, so the screen's "this month" is pinned there.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T12:00:00+05:30'));
  paymentsApi.listPayments.mockResolvedValue({ items: [payment()], total: 1, collectedInr: 3000, page: 1, limit: 100 });
  paymentsApi.recordPayment.mockResolvedValue({});
  const k = (childId, code, name, est, paidUntil, daysOverdue = 0) => ({ childId, code, name, programId: 'pr1', programName: 'Movers', estMonthlyInr: est, paidUntil, daysOverdue });
  paymentsApi.getPaymentSummary.mockResolvedValue({
    month: '2026-12', collectedInr: 9000, count: 2, previousInr: 6000, todayInr: 1500, todayCount: 1, cashInr: 2000, onlineInr: 7000,
    byMethod: [{ method: 'UPI', amountInr: 7000, count: 1 }, { method: 'CASH', amountInr: 2000, count: 1 }],
    enrolledKids: 4, expectedInr: 10000, outstandingInr: 2500,
    notPaid: [k('k9', 'LS-KID-26009', 'Diya', 2500, '2026-11-30')],
    renewals: [k('k5', 'LS-KID-26005', 'Kabir', 3000, '2026-12-31')],
    planRenewals: [
      { enrolmentId: 'e4', childId: 'k4', code: 'LS-KID-26004', name: 'Zoya', programName: 'Movers', planName: 'Monthly Plan', planPriceInr: 3000, endDate: '2026-11-20', ended: true },
      { enrolmentId: 'e5', childId: 'k5', code: 'LS-KID-26005', name: 'Kabir', programName: 'Movers', planName: 'Quarterly Plan', planPriceInr: 7500, endDate: '2026-12-31', ended: false },
    ],
    overdue: [k('k9', 'LS-KID-26009', 'Diya', 2500, '2026-11-30', 16)],
  });
  paymentsApi.voidPayment.mockResolvedValue({});
  paymentsApi.searchKids.mockResolvedValue([{ id: 'k1', code: 'LS-KID-26001', firstName: 'Aarav', lastName: null, primaryGuardian: null, current: { program: { id: 'pr1' } } }]);
  plansApi.listPlans.mockResolvedValue([{ id: 'p1', name: 'Monthly Plan', priceInr: 3000, durationMonths: 1, status: 'ACTIVE' }, { id: 'p2', name: 'Quarterly Plan', priceInr: 7500, durationMonths: 3, status: 'ACTIVE' }]);
  offersApi.listOffers.mockResolvedValue([{ id: 'o1', name: 'Diwali', discountType: 'PERCENT', discountValue: 10, allPlans: true, planIds: [], state: 'RUNNING', status: 'ACTIVE' }]);
  catalogue.listPrograms.mockResolvedValue([{ id: 'pr1', name: 'Movers' }]);
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.clearAllMocks();
});

describe('PaymentsTab', () => {
  it('shows the location under the program', async () => {
    renderTab();
    expect((await screen.findByText('KK Nagar')).closest('td').textContent).toBe('MoversKK Nagar');
  });

  it('downloads the receipt or the invoice of a payment', async () => {
    renderTab();
    fireEvent.click(await screen.findByRole('button', { name: 'Download receipt LS-RCPT-2627-0001' }));
    expect(papers.downloadReceipt).toHaveBeenCalledWith(expect.objectContaining({ id: 'pay1' }));
    expect(papers.downloadInvoice).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Download invoice LS-RCPT-2627-0001' }));
    expect(papers.downloadInvoice).toHaveBeenCalledWith(expect.objectContaining({ id: 'pay1' }));
  });

  it('lists the payments with kid, program, plan, month, method and the total collected', async () => {
    renderTab();
    expect(await screen.findByText('LS-RCPT-2627-0001')).toBeTruthy();
    expect(screen.getByText('Aarav')).toBeTruthy();
    expect(screen.getByText('Movers')).toBeTruthy();
    expect(screen.getByText('Monthly Plan')).toBeTruthy();
    expect(screen.getByText('Dec 26')).toBeTruthy();
    expect(screen.getByText('1 Dec 26')).toBeTruthy(); // paid on, two-digit year
    expect(screen.getByRole('columnheader', { name: 'Proof' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit' }).textContent).toBe(''); // icon only
    expect(screen.getAllByText('UPI').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Rs 3,000').length).toBeGreaterThan(0);
  });

  it('adding a payment: picking a plan and offer fills the amount, discount and months, then saves', async () => {
    renderTab();
    await screen.findByText('LS-RCPT-2627-0001');
    fireEvent.click(screen.getByText('Add Payment'));
    fireEvent.change(screen.getByPlaceholderText(/Type the kid/), { target: { value: 'aar' } });
    fireEvent.click(await screen.findByText('LS-KID-26001', { selector: 'span.text-xs' }));
    const plan = screen.getByDisplayValue('No plan (other fee)');
    await screen.findByText(/Quarterly Plan/);
    fireEvent.change(plan, { target: { value: 'p2' } });
    fireEvent.change(await screen.findByDisplayValue('No offer'), { target: { value: 'o1' } });
    expect(screen.getByDisplayValue('6750')).toBeTruthy(); // 7500 less 10%
    expect(screen.getByDisplayValue('750')).toBeTruthy();
    fireEvent.click(screen.getByText('Save Payment'));
    await waitFor(() => expect(paymentsApi.recordPayment).toHaveBeenCalledTimes(1));
    expect(paymentsApi.recordPayment).toHaveBeenCalledWith(expect.objectContaining({ childId: 'k1', programId: 'pr1', planId: 'p2', offerId: 'o1', amountInr: 6750, discountInr: 750, method: 'CASH' }));
  });

  it('a registration fee is added to the plan price and sent on its own', async () => {
    renderTab();
    await screen.findByText('LS-RCPT-2627-0001');
    fireEvent.click(screen.getByText('Add Payment'));
    fireEvent.change(screen.getByPlaceholderText(/Type the kid/), { target: { value: 'aar' } });
    fireEvent.click(await screen.findByText('LS-KID-26001', { selector: 'span.text-xs' }));
    await screen.findByText(/Quarterly Plan/);
    fireEvent.change(screen.getByDisplayValue('No plan (other fee)'), { target: { value: 'p2' } });
    const registration = screen.getByLabelText(/^Registration fee/);
    fireEvent.change(registration, { target: { value: '9000' } });
    fireEvent.change(screen.getByLabelText(/^Amount received/), { target: { value: '8500' } });
    fireEvent.click(screen.getByText('Save Payment'));
    expect(await screen.findByText('The registration fee cannot be more than the amount received.')).toBeTruthy();
    fireEvent.change(registration, { target: { value: '1000' } });
    expect(screen.getByLabelText(/^Amount received/).value).toBe('8500'); // 7500 + 1000
    fireEvent.click(screen.getByText('Save Payment'));
    await waitFor(() => expect(paymentsApi.recordPayment).toHaveBeenCalledWith(expect.objectContaining({ amountInr: 8500, registrationFeeInr: 1000 })));
  });

  it('the kid list works with the arrow keys and Enter, without submitting the form', async () => {
    paymentsApi.searchKids.mockResolvedValue([
      { id: 'k1', code: 'LS-KID-26001', firstName: 'Aarav', lastName: null, primaryGuardian: null, current: null },
      { id: 'k2', code: 'LS-KID-26002', firstName: 'Aadhya', lastName: null, primaryGuardian: null, current: null },
    ]);
    renderTab();
    await screen.findByText('LS-RCPT-2627-0001');
    fireEvent.click(screen.getByText('Add Payment'));
    const input = screen.getByPlaceholderText(/Type the kid/);
    fireEvent.change(input, { target: { value: 'aa' } });
    await screen.findByText('Aadhya');
    const selected = () => screen.getAllByRole('option').filter((o) => o.getAttribute('aria-selected') === 'true').map((o) => o.id);
    expect(selected()).toEqual(['pay-kid-k1']);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(selected()).toEqual(['pay-kid-k2']);
    fireEvent.keyDown(input, { key: 'ArrowDown' }); // wraps to the first
    fireEvent.keyDown(input, { key: 'ArrowUp' }); // and back to the last
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.queryByPlaceholderText(/Type the kid/)).toBeNull();
    expect(screen.getByText('LS-KID-26002')).toBeTruthy();
    expect(paymentsApi.recordPayment).not.toHaveBeenCalled();
  });

  it('shows collected with trend, estimated outstanding and rate, renewals and overdue; pays from a list', async () => {
    renderTab();
    expect(await screen.findByText('Rs 9,000')).toBeTruthy();
    expect(screen.getByText('▲ 50%')).toBeTruthy();
    expect(screen.getByText(/2 payments · \w+ \d{4}: Rs 6,000/)).toBeTruthy();
    expect(screen.getByText('Rs 2,500')).toBeTruthy();
    expect(screen.getByText('75% of Rs 10,000 collected')).toBeTruthy();
    expect(screen.getByText('Next: Kabir, 31 Dec 2026')).toBeTruthy();
    expect(screen.getByText('16d longest')).toBeTruthy();

    expect(screen.getByText('1 already ended')).toBeTruthy();

    // From the overdue list, the payment starts with the month after the paid months.
    fireEvent.click(screen.getAllByText('View 1 kid →')[1]);
    fireEvent.click(screen.getByText('Diya').closest('li').querySelector('button'));
    expect(screen.getByText('LS-KID-26009')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount received (Rs) *'), { target: { value: '3000' } });
    fireEvent.click(screen.getByText('Save Payment'));
    await waitFor(() => expect(paymentsApi.recordPayment).toHaveBeenCalledWith(expect.objectContaining({ childId: 'k9', periodFrom: '2026-12', periodTo: '2026-12' })));
  });

  it('the renewals list shows plans ending soon and plans already over, each with Renew Plan', async () => {
    renderTab();
    fireEvent.click(await screen.findByText('View 2 kids →'));
    expect(screen.getByText('ended 20 Nov 2026')).toBeTruthy();
    expect(screen.getByText('ends 31 Dec 2026')).toBeTruthy();
    expect(screen.getAllByText('Renew Plan')).toHaveLength(2);
  });

  it('the table offers Edit, not Void; voiding is inside Edit, needs a reason and keeps the payment', async () => {
    renderTab();
    await screen.findByText('LS-RCPT-2627-0001');
    expect(screen.queryByText('Void', { selector: 'button span' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByText('Void this payment'));
    const submit = screen.getByText('Void Payment', { selector: 'button' });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText(/wrong kid/), { target: { value: 'Entered twice' } });
    fireEvent.click(submit);
    await waitFor(() => expect(paymentsApi.voidPayment).toHaveBeenCalledWith('pay1', 'Entered twice'));
  });

  it('payment proof: the box is there for every method; a screenshot is sent with the payment; a wrong file type is refused', async () => {
    renderTab();
    await screen.findByText('LS-RCPT-2627-0001');
    fireEvent.click(screen.getByText('Add Payment'));
    expect(screen.getByText('Upload proof')).toBeTruthy(); // cash, the default
    fireEvent.change(screen.getByDisplayValue('Cash'), { target: { value: 'UPI' } });
    expect(screen.getByText('Upload proof')).toBeTruthy();
    const input = screen.getAllByTestId('proof-input').at(-1); // the form's, after the table's Add proof
    fireEvent.change(input, { target: { files: [new File(['GIF89a'], 'a.gif', { type: 'image/gif' })] } });
    expect(await screen.findByText(/must be a JPG, PNG or PDF/)).toBeTruthy();
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'upi.png', { type: 'image/png' })] } });
    expect(await screen.findByText('upi.png')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Type the kid/), { target: { value: 'aar' } });
    fireEvent.click(await screen.findByText('LS-KID-26001', { selector: 'span.text-xs' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: /Amount received/ }), { target: { value: '3000' } });
    fireEvent.click(screen.getByText('Save Payment'));
    await waitFor(() => expect(paymentsApi.recordPayment).toHaveBeenCalledTimes(1));
    expect(paymentsApi.recordPayment.mock.calls[0][0]).toMatchObject({ method: 'UPI', proof: expect.stringMatching(/^data:image\/png;base64,/) });
  });

  it('shows the kid ID under the name, and links to a proof', async () => {
    paymentsApi.listPayments.mockResolvedValue({ items: [payment({ hasProof: true })], total: 1, collectedInr: 3000, page: 1, limit: 100 });
    renderTab();
    const link = await screen.findByRole('link', { name: /View proof/ });
    expect(link.getAttribute('href')).toBe('/api/v1/payments/pay1/proof');
    const code = screen.getByText('LS-KID-26001', { selector: 'td span' });
    expect(code.className).toContain('block');
  });

  it('editing: a reference sent later is filled in, and only what changed is sent', async () => {
    paymentsApi.listPayments.mockResolvedValue({ items: [payment({ reference: null, hasProof: false })], total: 1, collectedInr: 3000, page: 1, limit: 100 });
    paymentsApi.updatePayment.mockResolvedValue({});
    renderTab();
    await screen.findByText('LS-RCPT-2627-0001');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByText(/Edit Payment · LS-RCPT-2627-0001/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/when the parent sends it/), { target: { value: 'UTR555' } });
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(paymentsApi.updatePayment).toHaveBeenCalledWith('pay1', { reference: 'UTR555' }));
  });

  it('editing: changing the amount sends only the amount, with no reason asked', async () => {
    paymentsApi.updatePayment.mockResolvedValue({});
    renderTab();
    await screen.findByText('LS-RCPT-2627-0001');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByDisplayValue('3000'), { target: { value: '2500' } });
    expect(screen.queryByText(/Reason for the change/)).toBeNull();
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(paymentsApi.updatePayment).toHaveBeenCalledWith('pay1', { amountInr: 2500 }));
  });
});
