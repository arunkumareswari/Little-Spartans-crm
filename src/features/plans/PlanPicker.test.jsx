// The plan picker: only the plans the program offers, the class count of plan x program, and the server's dates.
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PlanPicker from './PlanPicker';
import { classCountText, plansFor } from './planClasses';
import { listPrograms } from '../../services/catalogue';
import { listPlans } from '../../services/membershipPlans';
import { previewEnrolment } from '../../services/kids';

vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: vi.fn() }) }));
vi.mock('../../services/catalogue');
vi.mock('../../services/membershipPlans');
vi.mock('../../services/kids');

const plan = (id, name, over = {}) => ({ id, name, priceInr: 7500, status: 'ACTIVE', paidWeeks: 12, extraWeeks: 1, ...over });
const MONTHLY = plan('m', 'Monthly Plan', { priceInr: 3000, paidWeeks: 4, extraWeeks: 0 });
const QUARTERLY = plan('q', 'Quarterly Plan');

function Host({ program }) {
  const [value, setValue] = useState('');
  return <PlanPicker program={program} value={value} onChange={setValue} batchId="b1" startDate="2026-12-26" dob="2021-01-01" />;
}
const ui = (program, client) => <QueryClientProvider client={client}><Host program={program} /></QueryClientProvider>;

beforeEach(() => {
  listPrograms.mockResolvedValue([
    { id: 'p1', name: 'Movers', sessionsPerWeek: 2, planIds: [] },
    { id: 'p2', name: 'Graspers', sessionsPerWeek: 1, planIds: ['q'] },
  ]);
  listPlans.mockResolvedValue([MONTHLY, QUARTERLY, plan('x', 'Old Plan', { status: 'INACTIVE' })]);
  previewEnrolment.mockResolvedValue({ firstSessionDate: '2026-12-28', endDate: '2027-03-26', sessionsTotal: 26 });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('PlanPicker', () => {
  it('shows the class count and asks the server for the dates of the chosen plan', async () => {
    render(ui('Movers', new QueryClient()));
    await screen.findByText(/Quarterly Plan/);
    fireEvent.change(document.querySelector('select'), { target: { value: 'q' } });
    expect(await screen.findByText(/24 classes \(\+ up to 2 compensation\), .+ to .+/)).toBeTruthy();
    expect(previewEnrolment).toHaveBeenCalledWith({ batchId: 'b1', startDate: '2026-12-26', dob: '2021-01-01', planId: 'q' });
  });

  it('drops a plan the newly chosen program does not offer', async () => {
    const client = new QueryClient();
    const view = render(ui('Movers', client));
    await screen.findByText(/Monthly Plan/);
    fireEvent.change(document.querySelector('select'), { target: { value: 'm' } });
    view.rerender(ui('Graspers', client));
    await waitFor(() => expect(document.querySelector('select').value).toBe(''));
    expect([...document.querySelectorAll('option')].map((o) => o.value)).toEqual(['', 'q']);
  });
});

describe('planClasses', () => {
  it('counts classes by the program', () => {
    expect(classCountText(MONTHLY, { sessionsPerWeek: 2 })).toBe('8 classes');
    expect(classCountText(QUARTERLY, { sessionsPerWeek: 1 })).toBe('12 classes (+ up to 1 compensation)');
  });
  it('offers every active plan when the program lists none', () => {
    expect(plansFor({ planIds: [] }, [MONTHLY, plan('x', 'Old', { status: 'INACTIVE' })])).toEqual([MONTHLY]);
  });
});
