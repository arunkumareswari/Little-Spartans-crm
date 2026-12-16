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
