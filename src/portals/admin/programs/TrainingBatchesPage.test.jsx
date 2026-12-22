// Training Batches: the batch form sends class days, dates, classes per term, the coach ratio and the regular coaches.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TrainingBatchesPage from './TrainingBatchesPage';

const toast = vi.hoisted(() => vi.fn());
vi.mock('../../../context/CrmContext', () => ({ useCrm: () => ({ data: {}, addToast: toast }) }));

const api = vi.hoisted(() => ({
  listAllBatches: vi.fn(),
  createBatch: vi.fn(),
  updateBatch: vi.fn(),
  listAllPrograms: vi.fn(),
  listAllCenters: vi.fn(),
  listAllCoaches: vi.fn(),
}));
vi.mock('../../../services/batches', () => ({
  listAllBatches: api.listAllBatches, createBatch: api.createBatch, updateBatch: api.updateBatch,
  closeBatch: vi.fn(), getBatchRoster: vi.fn().mockResolvedValue([]), getBatchWaitlist: vi.fn().mockResolvedValue([]),
  addToWaitlist: vi.fn(), removeFromWaitlist: vi.fn(),
}));
vi.mock('../../../services/masterData', () => ({ listAllPrograms: api.listAllPrograms, listAllCenters: api.listAllCenters }));
vi.mock('../../../services/coaches', () => ({ listAllCoaches: api.listAllCoaches }));
vi.mock('../../../services/kids', () => ({ listAllKids: vi.fn().mockResolvedValue([]), addEnrolment: vi.fn(), withdrawEnrolment: vi.fn() }));
vi.mock('../../../services/assignments', () => ({ getAssignmentSummary: vi.fn().mockResolvedValue({ batches: [] }) }));

const CENTER = '11111111-1111-4111-8111-111111111111';
const PROGRAM = '22222222-2222-4222-8222-222222222222';
const RAVI = '33333333-3333-4333-8333-333333333333';
const MEENA = '44444444-4444-4444-8444-444444444444';
const BATCH = '55555555-5555-4555-8555-555555555555';

const batch = (over = {}) => ({
  id: BATCH, programId: PROGRAM, centerId: CENTER, name: 'Movers KK Evening', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00',
  capacity: 6, validFrom: '2026-12-01', validTo: null, status: 'ACTIVE', description: null, ageLabel: null, level: 'Beginner',
  defaultCoachId: RAVI, defaultCoach2Id: null, kidsPerCoach: 3, sessionsPerTerm: 12,
  defaultCoach: { id: RAVI, name: 'Ravi Kumar' }, defaultCoach2: null,
  center: { id: CENTER, name: 'KK Nagar' }, program: { id: PROGRAM, name: 'Movers', minAgeMonths: 42, maxAgeMonths: 60 },
  upcomingSessions: 10, enrolled: 0, waitlisted: 0, ...over,
});

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><TrainingBatchesPage /></QueryClientProvider>);
};
const click = (el) => act(async () => { fireEvent.click(el); });
const type = (el, value) => act(async () => { fireEvent.change(el, { target: { value } }); });

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  api.listAllBatches.mockResolvedValue([batch()]);
  api.listAllPrograms.mockResolvedValue([{
    id: PROGRAM, name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24, centerIds: [], status: 'ACTIVE',
    highlights: [], objectives: [],
  }]);
  api.listAllCenters.mockResolvedValue([{ id: CENTER, name: 'KK Nagar', city: 'Chennai', courts: [], address: '1 Main Rd', status: 'ACTIVE' }]);
  api.listAllCoaches.mockResolvedValue([
    { id: RAVI, fullName: 'Ravi Kumar', roles: ['COACH'], status: 'ACTIVE' },
    { id: MEENA, fullName: 'Meena S', roles: ['SUPER_COACH'], status: 'ACTIVE' },
    { id: 'gone', fullName: 'Old Coach', roles: ['COACH'], status: 'INACTIVE' },
  ]);
  api.createBatch.mockResolvedValue({});
  api.updateBatch.mockResolvedValue({});
});

describe('TrainingBatchesPage', () => {
  it('shows the regular coach, dates, classes per term, ratio and the real seat total', async () => {
    renderPage();
    expect(await screen.findByText('Movers KK Evening')).toBeTruthy();
    expect(screen.getByText('Ravi Kumar')).toBeTruthy();
    expect(screen.getByText(/From 1 Dec 2026 • 12 classes \/ term • Ratio 1 : 3/)).toBeTruthy();
    expect(screen.getByText('6 seats in total')).toBeTruthy();
  });

  it('creates a batch with day chips, dates, term, ratio and two coaches; warns when capacity is over the ratio', { timeout: 15000 }, async () => {
    renderPage();
    await screen.findByText('Movers KK Evening');
    await click(screen.getAllByRole('button', { name: /Create Batch/ })[0]);
    const dialog = screen.getByRole('button', { name: 'Cancel' }).closest('form');

    await type(within(dialog).getByPlaceholderText(/KK Nagar Movers Evening A/), 'Movers Weekend');
    await click(within(dialog).getByRole('button', { name: 'Weekends' }));
    expect(within(dialog).getByRole('button', { name: 'Sat' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(dialog).getByRole('button', { name: 'Mon' }).getAttribute('aria-pressed')).toBe('false');
    await type(within(dialog).getByLabelText('Start Time *'), '09:00');
    await type(within(dialog).getByLabelText('End Time *'), '10:00');
    await type(within(dialog).getByLabelText('Start Date *'), '2027-01-02');
    await type(within(dialog).getByLabelText('End Date'), '2027-06-30');
    expect(within(dialog).getByLabelText('Classes per Term').getAttribute('placeholder')).toBe('Program default: 24');
    await type(within(dialog).getByLabelText('Classes per Term'), '16');
    await type(within(dialog).getByLabelText('Coach : Kids Ratio'), '6');

    const coach1 = within(dialog).getByLabelText('Coach 1');
    expect(within(coach1).queryByText('Old Coach')).toBeNull(); // inactive coaches are not offered
    await type(coach1, RAVI);
    expect(within(dialog).getByText(/Capacity 20 is more: add a coach or lower the capacity/)).toBeTruthy();
    await type(within(dialog).getByLabelText(/Coach 2/), MEENA);
    expect(within(dialog).getByText(/Capacity 20 is more/)).toBeTruthy(); // 2 coaches × 6 = 12
    await type(within(dialog).getByDisplayValue('20'), '12');
    expect(within(dialog).getByText('At 1 : 6 with 2 coaches, up to 12 kids.')).toBeTruthy();

    await click(within(dialog).getByRole('button', { name: 'Create Batch' }));
    expect(api.createBatch).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Movers Weekend', programId: PROGRAM, centerId: CENTER, daysOfWeek: [6, 7], startTime: '09:00', endTime: '10:00',
      validFrom: '2027-01-02', validTo: '2027-06-30', sessionsPerTerm: 16, kidsPerCoach: 6, capacity: 12,
      defaultCoachId: RAVI, defaultCoach2Id: MEENA,
    }));
  });

  it('an edit sends the reason the admin typed, not a fixed one', async () => {
    renderPage();
    await screen.findByText('Movers KK Evening');
    await click(screen.getByRole('button', { name: /Edit/ }));
    const dialog = screen.getByRole('button', { name: 'Cancel' }).closest('form');
    expect(within(dialog).getByLabelText('Coach 1').value).toBe(RAVI);
    expect(within(dialog).getByLabelText('Start Time *').value).toBe('17:00');
    await type(within(dialog).getByLabelText('Coach 1'), MEENA);
    await type(within(dialog).getByLabelText('Reason for change *'), 'Ravi moved to mornings');
    await click(within(dialog).getByRole('button', { name: 'Save Batch' }));
    expect(api.updateBatch).toHaveBeenCalledWith(BATCH, expect.objectContaining({
      defaultCoachId: MEENA, daysOfWeek: [2, 4], startTime: '17:00', confirm: true, reason: 'Ravi moved to mornings',
    }));
  });

  it('program first: the location list has only the branches that program runs at', async () => {
    const ANNA = '66666666-6666-4666-8666-666666666666';
    api.listAllCenters.mockResolvedValue([
      { id: CENTER, name: 'KK Nagar', city: 'Chennai', courts: [], address: '1 Main Rd', status: 'ACTIVE' },
      { id: ANNA, name: 'Anna Nagar', city: 'Chennai', courts: [], address: '2 Main Rd', status: 'ACTIVE' },
    ]);
    api.listAllPrograms.mockResolvedValue([{
      id: PROGRAM, name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24, centerIds: [CENTER], status: 'ACTIVE',
      highlights: [], objectives: [],
    }]);
    renderPage();
    await screen.findByText('Movers KK Evening');
    await click(screen.getAllByRole('button', { name: /Create Batch/ })[0]);
    const dialog = screen.getByRole('button', { name: 'Cancel' }).closest('form');
    const labels = [...dialog.querySelectorAll('label')].map((l) => l.textContent);
    expect(labels.indexOf('Sports Program *')).toBeLessThan(labels.indexOf('Academy Location *'));
    const locationSelect = [...dialog.querySelectorAll('select')].find((el) => [...el.options].some((o) => o.text === 'Select Location'));
    expect([...locationSelect.options].map((o) => o.text)).toEqual(['Select Location', 'KK Nagar']);
    expect(locationSelect.value).toBe('KK Nagar'); // the only branch is picked for you
    const age = within(dialog).getByLabelText('Age Group');
    expect(age.value).toBe('3.5-5 yrs'); // the program's ages, not typed per batch
    expect(age.readOnly).toBe(true);
    expect(within(dialog).getByLabelText(/Coach 2/).closest('div').textContent).toMatch(/optional/);
  });
});
