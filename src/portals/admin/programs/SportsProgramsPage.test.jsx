// Sports Programs page: programs, centres and batches come from the API (src/services/masterData.js,
// batches.js), never from CrmContext data.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SportsProgramsPage from './SportsProgramsPage';
import { ApiError } from '../../../services/http';

vi.mock('../../../context/CrmContext', () => ({
  // An empty data object: the page must not need any mock slice.
  useCrm: () => ({ data: {}, addToast: vi.fn() }),
}));

const api = vi.hoisted(() => ({
  listAllPrograms: vi.fn(),
  createProgram: vi.fn(),
  updateProgram: vi.fn(),
  listAllCenters: vi.fn(),
  createCenter: vi.fn(),
  updateCenter: vi.fn(),
  deactivateCenter: vi.fn(),
  activateCenter: vi.fn(),
  listAllBatches: vi.fn(),
}));
vi.mock('../../../services/masterData', () => ({
  listAllPrograms: api.listAllPrograms, createProgram: api.createProgram, updateProgram: api.updateProgram,
  listAllCenters: api.listAllCenters, createCenter: api.createCenter, updateCenter: api.updateCenter,
  deactivateCenter: api.deactivateCenter, activateCenter: api.activateCenter,
}));
vi.mock('../../../services/batches', () => ({ listAllBatches: api.listAllBatches }));

const CENTER_A = '11111111-1111-4111-8111-111111111111';
const CENTER_B = '33333333-3333-4333-8333-333333333333';
const PROGRAM = '22222222-2222-4222-8222-222222222222';
const center = (id, name, status = 'ACTIVE') => ({ id, name, city: 'Chennai', courts: ['Court A'], address: '1 Main Rd', status });
const program = (over = {}) => ({
  id: PROGRAM, name: 'Junior Gymnastics', family: 'GYMNASTICS', minAgeMonths: 60, maxAgeMonths: 120, defaultSessionsTotal: 12, termWeeks: 12,
  descriptionMd: 'Balance and strength', philosophyMd: null, structureMd: null, category: 'Gymnastics', skillLevel: 'All Levels',
  programType: 'Ongoing Term', durationLabel: '60 mins / session', ageLabel: '5-10 yrs', highlights: [], objectives: [], coverImage: null,
  centerIds: [CENTER_A], status: 'ACTIVE', ...over,
});

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><SportsProgramsPage /></QueryClientProvider>);
};
const ready = () => screen.findAllByText('Junior Gymnastics');
const click = (el) => act(async () => { fireEvent.click(el); });
const openLocations = async () => click(screen.getByRole('button', { name: /Academy Locations/ }));
const locationRow = (name) => screen.getAllByText(name).map((el) => el.closest('div.rounded-xl')).find((row) => row && within(row).queryByText(/Activate|Deactivate/));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  api.listAllPrograms.mockResolvedValue([program()]);
  api.listAllCenters.mockResolvedValue([center(CENTER_A, 'Riverside Arena'), center(CENTER_B, 'Hilltop Hall', 'INACTIVE')]);
  api.listAllBatches.mockResolvedValue([{ id: 'b1', programId: PROGRAM, status: 'ACTIVE', enrolled: 7 }]);
});

describe('SportsProgramsPage', () => {
  it('lists programs from the API with an empty CrmContext data object', async () => {
    renderPage();
    expect((await ready()).length).toBeGreaterThan(0);
    expect(api.listAllPrograms).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Academy Locations \(1\)/ })).toBeTruthy();
  });

  it('renders while loading and the empty state when there are no programs', async () => {
    api.listAllPrograms.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByText('No programs match your current filters')).toBeTruthy();
    cleanup();
    api.listAllPrograms.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(api.listAllCenters).toHaveBeenCalled());
    expect(screen.getByText('No programs match your current filters')).toBeTruthy();
  });

  it('creates a program with the centre ids from the API (POST /programs)', async () => {
    api.createProgram.mockResolvedValue(program({ id: '44444444-4444-4444-8444-444444444444', name: 'Tiny Tumblers' }));
    renderPage();
    await ready();
    await click(screen.getByRole('button', { name: /Add New Program/ }));
    fireEvent.change(screen.getByPlaceholderText('e.g., Junior Basketball Academy'), { target: { value: 'Tiny Tumblers' } });
    const form = screen.getByPlaceholderText('e.g., Junior Basketball Academy').closest('form');
    // The first active centre from the API is pre-selected.
    expect(within(within(form).getByText('Riverside Arena').closest('label')).getByRole('checkbox').checked).toBe(true);
    await act(async () => { fireEvent.submit(form); });
    await waitFor(() => expect(api.createProgram).toHaveBeenCalled());
    expect(api.createProgram.mock.calls[0][0]).toMatchObject({ name: 'Tiny Tumblers', centerIds: [CENTER_A], status: 'ACTIVE' });
  });

  it('edits a program (PATCH /programs/:id)', async () => {
    api.updateProgram.mockResolvedValue(program({ name: 'Junior Gymnastics Plus' }));
    renderPage();
    await ready();
    await click(screen.getAllByRole('button', { name: /Edit/ })[0]);
    fireEvent.change(screen.getByPlaceholderText('e.g., Junior Basketball Academy'), { target: { value: 'Junior Gymnastics Plus' } });
    await act(async () => { fireEvent.submit(screen.getByPlaceholderText('e.g., Junior Basketball Academy').closest('form')); });
    await waitFor(() => expect(api.updateProgram).toHaveBeenCalled());
    expect(api.updateProgram.mock.calls[0]).toEqual([PROGRAM, expect.objectContaining({ name: 'Junior Gymnastics Plus', centerIds: [CENTER_A] })]);
  });

  it('takes half years in the age fields, with no spinner arrows, and sends them as months', async () => {
    api.updateProgram.mockResolvedValue(program());
    renderPage();
    await ready();
    await click(screen.getAllByRole('button', { name: /Edit/ })[0]);
    const min = screen.getByText('Minimum Age (yrs) *').parentElement.querySelector('input');
    const max = screen.getByText('Maximum Age (yrs) *').parentElement.querySelector('input');
    expect(min.getAttribute('step')).toBe('any');
    expect(min.className).toContain('appearance-none');
    fireEvent.change(min, { target: { value: '' } });
    expect(min.value).toBe(''); // the field can be emptied, it no longer snaps back to 1
    fireEvent.change(min, { target: { value: '1.5' } });
    fireEvent.change(max, { target: { value: '2.5' } });
    expect(min.value).toBe('1.5');
    await act(async () => { fireEvent.submit(min.closest('form')); });
    await waitFor(() => expect(api.updateProgram).toHaveBeenCalled());
    expect(api.updateProgram.mock.calls[0][1]).toEqual(expect.objectContaining({ minAgeMonths: 18, maxAgeMonths: 30 }));
  });

  it('deactivates a location only with confirm and the reason typed in the row', async () => {
    api.deactivateCenter.mockResolvedValue(center(CENTER_A, 'Riverside Arena', 'INACTIVE'));
    renderPage();
    await ready();
    await openLocations();
    await click(within(locationRow('Riverside Arena')).getByRole('button', { name: 'Deactivate' }));
    expect(api.deactivateCenter).not.toHaveBeenCalled();
    await click(screen.getByRole('button', { name: 'Confirm Deactivate' }));
    expect(api.deactivateCenter).not.toHaveBeenCalled(); // no reason yet
    fireEvent.change(screen.getByPlaceholderText('Reason (saved in the audit log)'), { target: { value: 'Venue lease ended' } });
    await click(screen.getByRole('button', { name: 'Confirm Deactivate' }));
    expect(api.deactivateCenter).toHaveBeenCalledWith(CENTER_A, { confirm: true, reason: 'Venue lease ended' });
  });

  it('activates a location with confirm and reason', async () => {
    api.activateCenter.mockResolvedValue(center(CENTER_B, 'Hilltop Hall'));
    renderPage();
    await ready();
    await openLocations();
    await click(within(locationRow('Hilltop Hall')).getByRole('button', { name: 'Activate' }));
    fireEvent.change(screen.getByPlaceholderText('Reason (saved in the audit log)'), { target: { value: 'Reopened after repairs' } });
    await click(screen.getByRole('button', { name: 'Confirm Activate' }));
    expect(api.activateCenter).toHaveBeenCalledWith(CENTER_B, { confirm: true, reason: 'Reopened after repairs' });
  });

  it('shows the server refusal (open batches) in the page error style', async () => {
    api.deactivateCenter.mockRejectedValue(new ApiError(422, { code: 'HAS_ACTIVE_BATCHES', detail: 'Riverside Arena still has open batches. Close them before deactivating the centre.' }));
    renderPage();
    await ready();
    await openLocations();
    await click(within(locationRow('Riverside Arena')).getByRole('button', { name: 'Deactivate' }));
    fireEvent.change(screen.getByPlaceholderText('Reason (saved in the audit log)'), { target: { value: 'Venue lease ended' } });
    await click(screen.getByRole('button', { name: 'Confirm Deactivate' }));
    const message = await screen.findByText(/Close them before deactivating the centre/);
    expect(message.closest('div').className).toContain('bg-rose-50');
  });

  it('shows a load error in the page error style', async () => {
    api.listAllPrograms.mockRejectedValue(new ApiError(500, { detail: 'Server unavailable' }));
    renderPage();
    expect((await screen.findByText(/Could not load programs: Server unavailable/)).className).toContain('bg-rose-50');
  });
});
