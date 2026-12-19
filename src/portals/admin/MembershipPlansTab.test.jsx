// Membership Plans tab: lists the plans from the API, asks for a reason when a price changes, shows each plan's price and N/A break fee.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MembershipPlansTab from './MembershipPlansTab';
import * as api from '../../services/membershipPlans';

vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: vi.fn() }) }));
vi.mock('../../services/membershipPlans');

const plan = (over = {}) => ({
  id: 'p1', name: 'Monthly Plan', priceInr: 3000, durationMonths: 1, registrationFeeInr: 1000, reportCardFeeInr: 1000, breakFeeInr: null,
  jerseyIncluded: false, batchCertificate: false, eventsDiscountPct: 0, freeClassFreeze: false, paymentWindowMonths: [], windowEnforced: false,
  notes: null, sortOrder: 1, status: 'ACTIVE',
  ...over,
});

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MembershipPlansTab /></QueryClientProvider>);
}

beforeEach(() => {
  api.listPlans.mockResolvedValue([plan(), plan({ id: 'p2', name: 'Annual Plan', priceInr: 18000, durationMonths: 10, breakFeeInr: 0, jerseyIncluded: true })]);
  api.updatePlan.mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('MembershipPlansTab', () => {
  it('lists the plans with price, duration and N/A break fee', async () => {
    renderTab();
    expect(await screen.findByText('Monthly Plan')).toBeTruthy();
    expect(screen.getByText('Rs 3,000')).toBeTruthy();
    expect(screen.getByText('1 month')).toBeTruthy();
    expect(screen.getByText('N/A')).toBeTruthy();
    expect(screen.getByText('Rs 18,000')).toBeTruthy();
    expect(screen.getByText('Extra fee')).toBeTruthy(); // the Monthly plan: no jersey price set
    expect(screen.getAllByText('Free').length).toBeGreaterThan(0); // the Annual plan: jersey included
  });

  it('a price change asks for a reason first, then sends it with confirm', async () => {
    renderTab();
    await screen.findByText('Monthly Plan');
    fireEvent.click(screen.getAllByRole('button', { name: 'Plan actions' })[0]);
    fireEvent.click(screen.getByRole('menuitem', { name: /Edit/ }));
    fireEvent.change(screen.getByDisplayValue('3000'), { target: { value: '3500' } });
    fireEvent.click(screen.getByText('Save Changes'));
    expect(await screen.findByText('Give a reason for the price, fee or duration change.')).toBeTruthy();
    expect(api.updatePlan).not.toHaveBeenCalled();
    fireEvent.change(screen.getByPlaceholderText('e.g. Yearly price revision'), { target: { value: 'Yearly revision' } });
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(api.updatePlan).toHaveBeenCalledTimes(1));
    expect(api.updatePlan).toHaveBeenCalledWith('p1', expect.objectContaining({ priceInr: 3500, confirm: true, reason: 'Yearly revision' }));
  });

  it('a note edit alone needs no reason', async () => {
    renderTab();
    await screen.findByText('Monthly Plan');
    fireEvent.click(screen.getAllByRole('button', { name: 'Plan actions' })[0]);
    fireEvent.click(screen.getByRole('menuitem', { name: /Edit/ }));
    fireEvent.change(screen.getByPlaceholderText('Optional'), { target: { value: 'Walk-in only' } });
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(api.updatePlan).toHaveBeenCalledTimes(1));
    expect(api.updatePlan.mock.calls[0][1]).not.toHaveProperty('confirm');
  });

  it('the three-dot menu deactivates or deletes a plan with a reason', async () => {
    api.archivePlan.mockResolvedValue({});
    api.deletePlan.mockResolvedValue(null);
    renderTab();
    await screen.findByText('Monthly Plan');
    expect(screen.queryByTitle(/Archive/)).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Plan actions' })[0]);
    fireEvent.click(screen.getByRole('menuitem', { name: /Deactivate/ }));
    fireEvent.change(screen.getByPlaceholderText('Why?'), { target: { value: 'Not sold now' } });
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(api.archivePlan).toHaveBeenCalledWith('p1', 'Not sold now'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Plan actions' })[1]);
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete/ }));
    expect(screen.getByText('Delete plan permanently?')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Why?'), { target: { value: 'Made by mistake' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.deletePlan).toHaveBeenCalledWith('p2', 'Made by mistake'));
  });
});
