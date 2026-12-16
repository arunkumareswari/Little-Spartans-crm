// Payments screen: lists what the front desk recorded, adds a payment with plan + offer, voids with a reason.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PaymentsTab from './PaymentsTab';
import * as paymentsApi from '../../services/payments';
import * as plansApi from '../../services/membershipPlans';
import * as offersApi from '../../services/offers';
import * as catalogue from '../../services/catalogue';

vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: vi.fn() }) }));
vi.mock('../../services/payments');
vi.mock('../../services/membershipPlans');
vi.mock('../../services/offers');
vi.mock('../../services/catalogue');

const payment = (over = {}) => ({
  id: 'pay1', receiptNo: 'LS-RCPT-2627-0001', childId: 'k1', childCode: 'LS-KID-26001', childName: 'Aarav', programId: 'pr1', programName: 'Movers',
  planId: 'p1', planName: 'Monthly Plan', offerId: null, offerName: null, periodFrom: '2026-12', periodTo: '2026-12', amountInr: 3000, discountInr: 0,
  method: 'UPI', reference: 'UTR123', paidOn: '2026-12-01', notes: null, status: 'PAID', voidReason: null, ...over,
});

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><PaymentsTab /></QueryClientProvider>);
}

beforeEach(() => {
  paymentsApi.listPayments.mockResolvedValue({ items: [payment()], total: 1, collectedInr: 3000, page: 1, limit: 100 });
  paymentsApi.recordPayment.mockResolvedValue({});
  const k = (childId, code, name, est, paidUntil, daysOverdue = 0) => ({ childId, code, name, programId: 'pr1', programName: 'Movers', estMonthlyInr: est, paidUntil, daysOverdue });
  paymentsApi.getPaymentSummary.mockResolvedValue({
    month: '2026-12', collectedInr: 9000, count: 2, previousInr: 6000, todayInr: 1500, todayCount: 1, cashInr: 2000, onlineInr: 7000,
    byMethod: [{ method: 'UPI', amountInr: 7000, count: 1 }, { method: 'CASH', amountInr: 2000, count: 1 }],
    enrolledKids: 4, expectedInr: 10000, outstandingInr: 2500,
    notPaid: [k('k9', 'LS-KID-26009', 'Diya', 2500, '2026-11-30')],
    renewals: [k('k5', 'LS-KID-26005', 'Kabir', 3000, '2026-12-31')],
    overdue: [k('k9', 'LS-KID-26009', 'Diya', 2500, '2026-11-30', 16)],
  });
  paymentsApi.voidPayment.mockResolvedValue({});
  paymentsApi.searchKids.mockResolvedValue([{ id: 'k1', code: 'LS-KID-26001', firstName: 'Aarav', lastName: null, primaryGuardian: null, current: { program: { id: 'pr1' } } }]);
  plansApi.listPlans.mockResolvedValue([{ id: 'p1', name: 'Monthly Plan', priceInr: 3000, durationMonths: 1, status: 'ACTIVE' }, { id: 'p2', name: 'Quarterly Plan', priceInr: 7500, durationMonths: 3, status: 'ACTIVE' }]);
  offersApi.listOffers.mockResolvedValue([{ id: 'o1', name: 'Diwali', discountType: 'PERCENT', discountValue: 10, allPlans: true, planIds: [], state: 'RUNNING', status: 'ACTIVE' }]);
  catalogue.listPrograms.mockResolvedValue([{ id: 'pr1', name: 'Movers' }]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PaymentsTab', () => {
  it('lists the payments with kid, program, plan, month, method and the total collected', async () => {
    renderTab();
    expect(await screen.findByText('LS-RCPT-2627-0001')).toBeTruthy();
    expect(screen.getByText('Aarav')).toBeTruthy();
    expect(screen.getByText('Movers')).toBeTruthy();
    expect(screen.getByText('Monthly Plan')).toBeTruthy();
    expect(screen.getByText('Dec 2026')).toBeTruthy();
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
    expect(screen.getByText(/▲ 50% vs Nov 2026/)).toBeTruthy();
    expect(screen.getByText('Rs 2,500')).toBeTruthy();
    expect(screen.getByText('75% collected')).toBeTruthy();
    expect(screen.getByText('Next: Kabir, paid until 31 Dec 2026')).toBeTruthy();
    expect(screen.getByText('Longest: Diya, 16 days')).toBeTruthy();
    expect(screen.getByText(/UPI Rs 7,000 · Cash Rs 2,000/)).toBeTruthy();

    // From the renewals list, the payment starts with the month after the paid months.
    fireEvent.click(screen.getAllByText('View 1 kid →')[1]);
    fireEvent.click(screen.getByText('Kabir').closest('li').querySelector('button'));
    expect(screen.getByText('LS-KID-26005')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount received (Rs) *'), { target: { value: '3000' } });
    fireEvent.click(screen.getByText('Save Payment'));
    await waitFor(() => expect(paymentsApi.recordPayment).toHaveBeenCalledWith(expect.objectContaining({ childId: 'k5', periodFrom: '2027-01', periodTo: '2027-01' })));
  });

  it('voiding needs a reason and keeps the payment', async () => {
    renderTab();
    await screen.findByText('LS-RCPT-2627-0001');
    fireEvent.click(screen.getByTitle(/Void this payment/));
    const submit = screen.getByText('Void Payment', { selector: 'button' });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText(/wrong kid/), { target: { value: 'Entered twice' } });
    fireEvent.click(submit);
    await waitFor(() => expect(paymentsApi.voidPayment).toHaveBeenCalledWith('pay1', 'Entered twice'));
  });
});
