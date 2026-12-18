// Offers tab: lists offers with their discount, plans and state; asks for a reason when the discount changes.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OffersTab from './OffersTab';
import * as offersApi from '../../services/offers';
import * as plansApi from '../../services/membershipPlans';

vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: vi.fn() }) }));
vi.mock('../../services/offers');
vi.mock('../../services/membershipPlans');

const offer = (over = {}) => ({
  id: 'o1', name: 'Diwali 2026', discountType: 'PERCENT', discountValue: 10, startsOn: '2026-12-01', endsOn: '2026-12-31', allPlans: false,
  planIds: ['p1'], promoCode: 'DIWALI26', maxRedemptions: 50, notes: null, status: 'ACTIVE', state: 'RUNNING', ...over,
});

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><OffersTab /></QueryClientProvider>);
}

beforeEach(() => {
  offersApi.listOffers.mockResolvedValue([offer(), offer({ id: 'o2', name: 'Referral', discountType: 'FLAT', discountValue: 500, allPlans: true, planIds: [], promoCode: null, maxRedemptions: null, endsOn: null, state: 'ENDED' })]);
  plansApi.listPlans.mockResolvedValue([{ id: 'p1', name: 'Monthly Plan', status: 'ACTIVE' }, { id: 'p2', name: 'Annual Plan', status: 'ACTIVE' }]);
  offersApi.updateOffer.mockResolvedValue({});
  offersApi.createOffer.mockResolvedValue({});
  offersApi.archiveOffer.mockResolvedValue({});
  offersApi.offerStats.mockResolvedValue([
    { offerId: 'o1', enquiries: 14, enrolled: 6, discountInr: 1800, byProgram: [{ programName: 'Movers', enquiries: 9, enrolled: 4, discountInr: 1200 }, { programName: 'Pre-K', enquiries: 5, enrolled: 2, discountInr: 600 }] },
  ]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('OffersTab', () => {
  it('lists the offers with discount, plans, code, limit and state', async () => {
    renderTab();
    expect(await screen.findByText('Diwali 2026')).toBeTruthy();
    expect(screen.getByText('10% off')).toBeTruthy();
    expect(screen.getByText('Monthly Plan')).toBeTruthy();
    expect(screen.getByText('DIWALI26')).toBeTruthy();
    expect(screen.getByText('Rs 500 off')).toBeTruthy();
    expect(screen.getByText('All plans')).toBeTruthy();
    expect(screen.getByText('Running')).toBeTruthy();
    expect(screen.getByText('Ended')).toBeTruthy();
    expect(screen.getByText('No end date')).toBeTruthy();
  });

  it('a discount change asks for a reason first; a plan change does not', async () => {
    renderTab();
    await screen.findByText('Diwali 2026');
    fireEvent.click(screen.getAllByRole('button', { name: 'Offer actions' })[0]);
    fireEvent.click(screen.getByRole('menuitem', { name: /Edit/ }));
    fireEvent.change(screen.getByDisplayValue('10'), { target: { value: '15' } });
    fireEvent.click(screen.getByText('Save Changes'));
    expect(await screen.findByText('Give a reason for the discount change.')).toBeTruthy();
    expect(offersApi.updateOffer).not.toHaveBeenCalled();
    fireEvent.change(screen.getByPlaceholderText('e.g. Bigger festival push'), { target: { value: 'Festival push' } });
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(offersApi.updateOffer).toHaveBeenCalledTimes(1));
    expect(offersApi.updateOffer).toHaveBeenCalledWith('o1', expect.objectContaining({ discountValue: 15, confirm: true, reason: 'Festival push' }));
  });

  it('adding an offer needs the plans or "All plans" and sends the body', async () => {
    renderTab();
    await screen.findByText('Diwali 2026');
    fireEvent.click(screen.getByText('Add Offer'));
    fireEvent.change(screen.getByPlaceholderText('e.g. Diwali 2026'), { target: { value: 'Pongal' } });
    fireEvent.change(screen.getByLabelText('Discount (%) *'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Starts on *'), { target: { value: '2027-01-10' } });
    fireEvent.click(screen.getAllByText('Add Offer').pop());
    await waitFor(() => expect(offersApi.createOffer).toHaveBeenCalledTimes(1));
    expect(offersApi.createOffer).toHaveBeenCalledWith(expect.objectContaining({ name: 'Pongal', discountType: 'PERCENT', discountValue: 20, startsOn: '2027-01-10', allPlans: true, planIds: [] }));
  });

  it('shows enquiries and enrolled per offer, and by program when the offer is opened', async () => {
    renderTab();
    expect(await screen.findByText('14')).toBeTruthy();
    expect(screen.getByText('6')).toBeTruthy();
    expect(screen.queryByText('Converted')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Diwali 2026' }));
    expect(screen.getByText('Diwali 2026: how it did')).toBeTruthy();
    expect(screen.getByText('Movers')).toBeTruthy();
    expect(screen.getByText('Pre-K')).toBeTruthy();
    expect(screen.getByText('Rs 1,800 off in all')).toBeTruthy();
  });

  it('the three-dot menu stops an offer without asking a reason', async () => {
    renderTab();
    await screen.findByText('Diwali 2026');
    expect(screen.queryByTitle(/Archive/)).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Offer actions' })[0]);
    fireEvent.click(screen.getByRole('menuitem', { name: /Stop/ }));
    expect(screen.queryByPlaceholderText('Why?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stop Offer' }));
    await waitFor(() => expect(offersApi.archiveOffer).toHaveBeenCalledWith('o1'));
  });

  it('a stopped offer shows as Stopped and offers Start again', async () => {
    offersApi.listOffers.mockResolvedValue([offer({ status: 'INACTIVE', state: 'ARCHIVED' })]);
    renderTab();
    expect(await screen.findByText('Stopped')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Offer actions' }));
    expect(screen.getByRole('menuitem', { name: /Start again/ })).toBeTruthy();
  });
});
