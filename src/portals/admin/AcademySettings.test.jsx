// Academy Settings, Center Management and Academic Calendar tabs: everything comes from the API
// (src/services/masterData.js, academyCalendar.js, catalogue.js), never from CrmContext data.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AcademySettings from './AcademySettings';
import { ApiError } from '../../services/http';

const crm = vi.hoisted(() => ({ activeSubTab: 'centers', addToast: vi.fn() }));
vi.mock('../../context/CrmContext', () => ({
  // An empty data object: the page must not need any mock slice.
  useCrm: () => ({ data: {}, currentUser: { id: 'u1', role: 'admin' }, activeSubTab: crm.activeSubTab, setActiveSubTab: vi.fn(), setCurrentPortal: vi.fn(), currentView: 'settings', setCurrentView: vi.fn(), addToast: crm.addToast }),
}));
vi.mock('./BrandIdentityPaletteSection', () => ({ default: () => null }));
vi.mock('./TermsManagementModule', () => ({ default: () => null }));
vi.mock('../../features/reports/useAcademyProfileApi', () => ({ useAcademyProfileApi: () => ({ profile: undefined, updateAcademyGeneralInfo: vi.fn() }) }));
vi.mock('../../features/access/useSettingsAuditApi', () => ({ useSettingsAuditApi: () => ({ entries: [], isLoading: false }) }));

const api = vi.hoisted(() => ({
  listAllCenters: vi.fn(),
  createCenter: vi.fn(),
  updateCenter: vi.fn(),
  deactivateCenter: vi.fn(),
  activateCenter: vi.fn(),
  listHolidays: vi.fn(),
  declareHoliday: vi.fn(),
  removeHoliday: vi.fn(),
  getAcademicYear: vi.fn(),
  saveAcademicYear: vi.fn(),
  listPrograms: vi.fn(),
}));
vi.mock('../../services/masterData', () => ({
  listAllCenters: api.listAllCenters, createCenter: api.createCenter, updateCenter: api.updateCenter,
  deactivateCenter: api.deactivateCenter, activateCenter: api.activateCenter,
}));
vi.mock('../../services/academyCalendar', () => ({
  listHolidays: api.listHolidays, declareHoliday: api.declareHoliday, removeHoliday: api.removeHoliday,
  getAcademicYear: api.getAcademicYear, saveAcademicYear: api.saveAcademicYear,
}));
vi.mock('../../services/catalogue', () => ({ listPrograms: api.listPrograms }));

const center = (over = {}) => ({
  id: '11111111-1111-4111-8111-111111111111', name: 'Riverside Arena', code: 'LS-RIV', address: '1 River Rd', city: 'Chennai', state: 'Tamil Nadu',
  pinCode: '600001', venueManagerName: null, venueManagerPhone: null, operatingDays: null, operatingHours: null, capacity: 40,
  courts: ['Court A'], status: 'ACTIVE', ...over,
});
const holiday = { id: '22222222-2222-4222-8222-222222222222', dateFrom: '2026-12-25', dateTo: '2026-12-25', reason: 'PUBLIC', note: 'Winter Break', category: 'National Holiday' };

const renderPage = (tab = 'centers') => {
  crm.activeSubTab = tab;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><AcademySettings /></QueryClientProvider>);
};
// Wait until the page has rendered the mocked API answers.
const settle = () => waitFor(() => expect(screen.queryAllByText(/Riverside Arena|Winter Break|2026-2027|Total Centers/).length + screen.queryAllByDisplayValue('2026-2027').length).toBeGreaterThan(0)).then(() => act(async () => { await new Promise((r) => setTimeout(r, 10)); }));
const click = (el) => act(async () => { fireEvent.click(el); });
const reasonBox = () => screen.getByPlaceholderText('Reason (saved in the audit log)');
const dialogButton = (name) => within(reasonBox().closest('div.bg-white')).getByRole('button', { name });

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  api.listAllCenters.mockResolvedValue([center(), center({ id: '33333333-3333-4333-8333-333333333333', name: 'Hilltop Hall', code: 'LS-HIL', status: 'INACTIVE' })]);
  api.listHolidays.mockResolvedValue([holiday]);
  api.getAcademicYear.mockResolvedValue({ academicYear: '2026-2027' });
  api.listPrograms.mockResolvedValue([{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }]);
});

describe('AcademySettings: Center Management', () => {
  it('lists the centres from the API with an empty CrmContext data object', async () => {
    renderPage('centers');
    await settle();
    expect(api.listAllCenters).toHaveBeenCalled();
    expect((await screen.findAllByText('Riverside Arena')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Hilltop Hall').length).toBeGreaterThan(0);
  });

  it('renders while loading and with no centres (empty state)', async () => {
    api.listAllCenters.mockReturnValue(new Promise(() => {}));
    renderPage('centers');
    expect(screen.getByText('Academy Centers Directory')).toBeTruthy();
    expect(screen.queryByText('Riverside Arena')).toBeNull();
    cleanup();
    api.listAllCenters.mockResolvedValue([]);
    renderPage('centers');
    await waitFor(() => expect(api.listAllCenters).toHaveBeenCalled());
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(screen.getByText('Total Centers').nextSibling.textContent).toBe('0');
  });

  it('creates a centre with the form values (POST /centers)', async () => {
    api.createCenter.mockResolvedValue(center({ id: '44444444-4444-4444-8444-444444444444', name: 'Lakeside Court' }));
    renderPage('centers');
    await settle();
    await click(screen.getAllByText('Add New Center')[0]);
    fireEvent.change(screen.getByPlaceholderText('e.g. Arumbakkam'), { target: { value: 'Lakeside Court' } });
    fireEvent.change(screen.getByPlaceholderText('e.g. LS-ARM'), { target: { value: 'LS-LAK' } });
    fireEvent.change(screen.getByPlaceholderText('e.g. 12 Poonamallee High Rd, Arumbakkam'), { target: { value: '5 Lake Rd' } });
    await act(async () => { fireEvent.submit(screen.getByPlaceholderText('e.g. Arumbakkam').closest('form')); });
    await settle();
    expect(api.createCenter).toHaveBeenCalledWith(expect.objectContaining({ name: 'Lakeside Court', code: 'LS-LAK', address: '5 Lake Rd' }));
  });

  it('edits a centre (PATCH /centers/:id)', async () => {
    api.updateCenter.mockResolvedValue(center({ address: '2 River Rd' }));
    renderPage('centers');
    await settle();
    await click(screen.getAllByTitle('Edit Center')[0]);
    fireEvent.change(screen.getByPlaceholderText('e.g. 12 Poonamallee High Rd, Arumbakkam'), { target: { value: '2 River Rd' } });
    await act(async () => { fireEvent.submit(screen.getByPlaceholderText('e.g. Arumbakkam').closest('form')); });
    await settle();
    expect(api.updateCenter).toHaveBeenCalledWith(center().id, expect.objectContaining({ name: 'Riverside Arena', address: '2 River Rd' }));
    expect(api.updateCenter.mock.calls[0][1]).not.toHaveProperty('status');
  });

  it('deactivates a centre only with confirm and the reason typed in the dialog', async () => {
    api.deactivateCenter.mockResolvedValue(center({ status: 'INACTIVE' }));
    renderPage('centers');
    await settle();
    await click(screen.getAllByTitle('Deactivate Center')[0]);
    expect(api.deactivateCenter).not.toHaveBeenCalled();
    await click(dialogButton('Deactivate'));
    expect(api.deactivateCenter).not.toHaveBeenCalled(); // no reason yet
    fireEvent.change(reasonBox(), { target: { value: 'Venue lease ended' } });
    await click(dialogButton('Deactivate'));
    expect(api.deactivateCenter).toHaveBeenCalledWith(center().id, { confirm: true, reason: 'Venue lease ended' });
  });

  it('activates an inactive centre with confirm and reason', async () => {
    api.activateCenter.mockResolvedValue(center());
    renderPage('centers');
    await settle();
    await click(screen.getAllByTitle('Activate Center')[0]);
    fireEvent.change(reasonBox(), { target: { value: 'Reopened after repairs' } });
    await click(dialogButton('Activate'));
    expect(api.activateCenter).toHaveBeenCalledWith('33333333-3333-4333-8333-333333333333', { confirm: true, reason: 'Reopened after repairs' });
  });

  it('shows the server refusal (open batches) in the error style and keeps the dialog open', async () => {
    api.deactivateCenter.mockRejectedValue(new ApiError(422, { code: 'HAS_ACTIVE_BATCHES', detail: 'Riverside Arena still has open batches. Close them before deactivating the centre.' }));
    renderPage('centers');
    await settle();
    await click(screen.getAllByTitle('Deactivate Center')[0]);
    fireEvent.change(reasonBox(), { target: { value: 'Venue lease ended' } });
    await click(dialogButton('Deactivate'));
    const message = screen.getByText(/Close them before deactivating the centre/);
    expect(message.className).toContain('bg-rose-50');
    expect(reasonBox()).toBeTruthy();
  });

  it('shows a load error in the page error style', async () => {
    api.listAllCenters.mockRejectedValue(new ApiError(500, { detail: 'Server unavailable' }));
    renderPage('centers');
    await settle();
    expect((await screen.findByText(/Could not load: Server unavailable/, {}, { timeout: 3000 })).className).toContain('bg-rose-50');
  });
});

describe('AcademySettings: Academic Calendar', () => {
  it('lists holidays and the academic year from the API', async () => {
    renderPage('calendar');
    await settle();
    expect(await screen.findByText('Winter Break')).toBeTruthy();
    await waitFor(() => expect(screen.getByDisplayValue('2026-2027')).toBeTruthy());
  });

  it('removes a holiday only with confirm and a reason', async () => {
    api.removeHoliday.mockResolvedValue(null);
    renderPage('calendar');
    await settle();
    await click(screen.getByTitle('Remove holiday'));
    fireEvent.change(reasonBox(), { target: { value: 'Declared by mistake' } });
    await click(dialogButton('Remove'));
    expect(api.removeHoliday).toHaveBeenCalledWith(holiday.id, { confirm: true, reason: 'Declared by mistake' });
  });
});

describe('AcademySettings: overview', () => {
  it('counts active programs from the API, not from CrmContext', async () => {
    renderPage('academy');
    await settle();
    await waitFor(() => expect(screen.getByText('Active Programs').closest('div.rounded-2xl').textContent).toContain('3'));
  });
});

describe('AcademySettings: no sample academy data', () => {
  it('takes no CrmContext data and has no sample phone or email', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const src = readFileSync(resolve(process.cwd(), 'src/portals/admin/AcademySettings.jsx'), 'utf8');
    expect(src).not.toMatch(/data\.academy|contact@littlespartans/);
  });
});
