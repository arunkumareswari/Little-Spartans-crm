// Renewing a plan: the last program, batch and plan are filled in; then the payment, then the activation.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PackFlow from './PackFlow';
import * as kids from '../../services/kids';
import { listActiveBatches } from '../../services/batches';
import { listPrograms } from '../../services/catalogue';
import { listPlans } from '../../services/membershipPlans';
import { listOffers } from '../../services/offers';
import { recordPayment } from '../../services/payments';

const addToast = vi.hoisted(() => vi.fn());
vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast }) }));
vi.mock('../../services/kids');
vi.mock('../../services/batches');
vi.mock('../../services/catalogue');
vi.mock('../../services/membershipPlans');
vi.mock('../../services/offers');
vi.mock('../../services/payments');

const enrolment = (over) => ({
  id: 'e1', program: { id: 'pr1', name: 'Movers' }, batch: { id: 'b1', name: 'Movers Tue/Thu' }, center: { id: 'c1', name: 'KK Nagar' }, plan: { id: 'q', name: 'Quarterly Plan' },
  phase: 'RUNNING', startDate: '2026-12-26', firstSessionDate: '2026-12-29', endDate: '2099-03-26', sessionsTotal: 26, version: 3, ...over,
});
const kid = { id: 'k1', code: 'LS-KID-26001', firstName: 'Aarav', lastName: null, dob: '2022-06-01', enrolments: [enrolment()] };
const next = enrolment({ id: 'e2', phase: 'PENDING', startDate: '2099-03-27', endDate: '2099-06-25', version: 1 });
const onClose = vi.fn();
const open = (target) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PackFlow target={target} onClose={onClose} /></QueryClientProvider>);
const click = (el) => act(async () => { fireEvent.click(el); });

beforeEach(() => {
  kids.getKid.mockResolvedValue(kid);
  kids.previewEnrolment.mockResolvedValue({ firstSessionDate: '2099-03-31', endDate: '2099-06-25', sessionsTotal: 26 });
  kids.addEnrolment.mockResolvedValue({ ...kid, enrolments: [enrolment(), next] });
  kids.activateEnrolment.mockResolvedValue({});
  listActiveBatches.mockResolvedValue([{ id: 'b1', name: 'Movers Tue/Thu', center: { name: 'KK Nagar' }, program: { name: 'Movers' }, centerId: 'c1', programId: 'pr1', capacity: 10, daysOfWeek: [2, 4], startTime: '17:00', endTime: '17:50' }]);
  listPrograms.mockResolvedValue([{ id: 'pr1', name: 'Movers', sessionsPerWeek: 2, planIds: [] }]);
  listPlans.mockResolvedValue([{ id: 'q', name: 'Quarterly Plan', priceInr: 7500, durationMonths: 3, paidWeeks: 12, extraWeeks: 1, status: 'ACTIVE' }]);
  listOffers.mockResolvedValue([]);
  recordPayment.mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('PackFlow', () => {
  it('renews with the last choices, takes the payment for the plan, then activates', async () => {
    open({ kidId: 'k1', renew: 'e1' });
    expect(await screen.findByText('Renew Plan')).toBeTruthy();
    expect(screen.getByText('Aarav · LS-KID-26001')).toBeTruthy();
    await screen.findByText(/24 classes \(\+ up to 2 compensation\)/);
    await click(screen.getByText('Next: Payment'));
    expect(kids.addEnrolment).toHaveBeenCalledWith('k1', { batchId: 'b1', startDate: '2099-03-27', planId: 'q', renewalOfId: 'e1', renewalVersion: 3, pending: true });

    await waitFor(() => expect(screen.getByLabelText('Amount received (Rs) *').value).toBe('7500'));
    await click(screen.getByText('Save Payment'));
    expect(recordPayment).toHaveBeenCalledWith(expect.objectContaining({ childId: 'k1', planId: 'q', periodFrom: '2099-03', periodTo: '2099-06', amountInr: 7500 }));
    expect(onClose).not.toHaveBeenCalled();

    await click(await screen.findByText('Activate Pack'));
    expect(kids.activateEnrolment).toHaveBeenCalledWith('e2');
    expect(onClose).toHaveBeenCalled();
  });

  it('lists only the batches of the chosen location', async () => {
    const [here] = await listActiveBatches();
    listActiveBatches.mockResolvedValue([here, { ...here, id: 'b2', name: 'Movers Mon/Wed', center: { name: 'Kilpauk' }, centerId: 'c2', daysOfWeek: [1, 3] }]);
    open({ kidId: 'k1', renew: 'e1' });
    await waitFor(() => expect(screen.getByLabelText('Location').value).toBe('c1'));
    const batches = () => [...screen.getByLabelText('Batch').options].map((o) => o.textContent);
    expect(batches()).toEqual(['Choose a batch', 'Movers · Tue/Thu · 5:00 PM - 5:50 PM']);
    await act(async () => { fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'c2' } }); });
    expect(batches()).toEqual(['Choose a batch', 'Movers · Mon/Wed · 5:00 PM - 5:50 PM']);
    expect(screen.getByLabelText('Batch').value).toBe('');
    await click(screen.getByText('Next: Payment'));
    expect(screen.getByText('Choose a batch.')).toBeTruthy();
    expect(kids.addEnrolment).not.toHaveBeenCalled();
  });

  describe('a kid who has outgrown the program', () => {
    const band = (id, name, min, max, family = 'MULTI_SPORTS') => ({ id, name, family, minAgeMonths: min * 12, maxAgeMonths: max * 12, sessionsPerWeek: 2, planIds: [] });
    const gamers = band('pr1', 'Gamers', 4, 5);
    const teamers = band('pr2', 'Teamers', 5, 6);
    // 5 on 30 Mar 2099: after the start date (27 Mar), before the first class (31 Mar)
    const grown = { ...kid, dob: '2094-03-30' };
    const programsShown = () => [...screen.getByLabelText('Program').options].map((o) => o.textContent);

    it('is offered the next program, and only programs for the age', async () => {
      kids.getKid.mockResolvedValue(grown);
      const [here] = await listActiveBatches();
      listPrograms.mockResolvedValue([band('pr0', 'Movers', 3, 4), band('pr3', 'Flippers', 5, 10, 'GYMNASTICS'), gamers, teamers]);
      listActiveBatches.mockResolvedValue([here, ...['pr0', 'pr2', 'pr3'].map((programId) => ({ ...here, id: `b-${programId}`, programId }))]);
      open({ kidId: 'k1', renew: 'e1' });
      expect(await screen.findByText('Aarav will be 5 yrs old')).toBeTruthy();
      expect(programsShown()).toEqual(['Flippers', 'Gamers', 'Teamers']);
      await click(screen.getByText('Next: Payment'));
      expect(screen.getByText('Choose a program for a kid of 5 yrs.')).toBeTruthy();
      expect(kids.addEnrolment).not.toHaveBeenCalled();

      await click(screen.getByText('Change to Teamers'));
      expect(screen.getByLabelText('Program').value).toBe('pr2');
      expect(screen.getByLabelText('Location').value).toBe('c1');
      await act(async () => { fireEvent.change(screen.getByLabelText('Batch'), { target: { value: 'b-pr2' } }); });
      expect(screen.queryByText('Aarav will be 5 yrs old')).toBeNull();
      await click(screen.getByText('Next: Payment'));
      expect(kids.addEnrolment).toHaveBeenCalledWith('k1', expect.objectContaining({ batchId: 'b-pr2', planId: 'q', renewalOfId: 'e1' }));
    });

    it('is told when the next program has no batch', async () => {
      kids.getKid.mockResolvedValue(grown);
      listPrograms.mockResolvedValue([gamers, teamers]);
      open({ kidId: 'k1', renew: 'e1' });
      expect(await screen.findByText(/Teamers is the right program now, but it has no batch yet/)).toBeTruthy();
      expect(screen.queryByText('Change to Teamers')).toBeNull();
    });
  });

  it('keeps the last plan when the programs load before the plans', async () => {
    let plansArrive;
    listPlans.mockReturnValue(new Promise((resolve) => { plansArrive = resolve; }));
    open({ kidId: 'k1', renew: 'e1' });
    await screen.findByText('Renew Plan');
    await waitFor(() => expect(listPrograms).toHaveBeenCalled());
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await act(async () => { plansArrive([{ id: 'q', name: 'Quarterly Plan', priceInr: 7500, durationMonths: 3, paidWeeks: 12, extraWeeks: 1, status: 'ACTIVE' }]); });
    await waitFor(() => expect(screen.getByLabelText('Membership Plan').value).toBe('q'));
  });

  it('a kid just enrolled starts at the payment; closing it leaves the pack waiting', async () => {
    open({ kid, pack: next });
    expect(await screen.findByText('Add Payment')).toBeTruthy();
    await click(screen.getByText('Cancel'));
    expect(onClose).toHaveBeenCalled();
    expect(recordPayment).not.toHaveBeenCalled();
    expect(kids.activateEnrolment).not.toHaveBeenCalled();
  });
});
