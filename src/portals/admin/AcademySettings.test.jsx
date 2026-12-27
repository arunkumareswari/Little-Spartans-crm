// Settings tabs: everything comes from the API, never from CrmContext data.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AcademySettings from './AcademySettings';
import { ApiError } from '../../services/http';

const academy = vi.hoisted(() => ({ profile: { name: 'Little Spartans', tagline: '', phone: '98400 00000', email: 'desk@academy.test', website: '' }, save: vi.fn() }));
const crm = vi.hoisted(() => ({ activeSubTab: 'centers', addToast: vi.fn() }));
vi.mock('../../context/CrmContext', () => ({
  // An empty data object: the page must not need any mock slice.
  useCrm: () => ({ data: {}, currentUser: { id: 'u1', role: 'admin' }, activeSubTab: crm.activeSubTab, setActiveSubTab: vi.fn(), setCurrentPortal: vi.fn(), currentView: 'settings', setCurrentView: vi.fn(), addToast: crm.addToast }),
}));
vi.mock('./TermsManagementModule', () => ({ default: () => null }));
vi.mock('../../features/reports/useAcademyProfileApi', () => ({ useAcademyProfileApi: () => ({ profile: academy.profile, updateAcademyGeneralInfo: academy.save }) }));
vi.mock('../../features/access/useSettingsAuditApi', () => ({ useSettingsAuditApi: (show) => ({ logs: show === 'logins' ? [{ id: '2', user: 'Asha', action: 'Logged in', reason: '' }] : [{ id: '1', user: 'Asha', action: 'Added holiday: Pongal', reason: 'Festival' }] }) }));

const api = vi.hoisted(() => ({
  listAllCenters: vi.fn(),
  createCenter: vi.fn(),
  updateCenter: vi.fn(),
  deactivateCenter: vi.fn(),
  activateCenter: vi.fn(),
  listHolidays: vi.fn(),
  declareHoliday: vi.fn(),
  removeHoliday: vi.fn(),
}));
vi.mock('../../services/masterData', () => ({
  listAllCenters: api.listAllCenters, createCenter: api.createCenter, updateCenter: api.updateCenter,
  deactivateCenter: api.deactivateCenter, activateCenter: api.activateCenter,
}));
vi.mock('../../services/academyCalendar', () => ({
  listHolidays: api.listHolidays, declareHoliday: api.declareHoliday, removeHoliday: api.removeHoliday,
}));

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
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const click = (el) => act(async () => { fireEvent.click(el); });
const pick = async (name, option) => { await click(screen.getByLabelText(`Options for ${name}`)); await click(screen.getByRole('menuitem', { name: option })); };
const reasonBox = () => screen.getByLabelText('Reason');
const dialogButton = (name) => within(reasonBox().closest('form')).getByRole('button', { name });
const submit = (el) => act(async () => { fireEvent.submit(el.closest('form')); });

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  api.listAllCenters.mockResolvedValue([center(), center({ id: '33333333-3333-4333-8333-333333333333', name: 'Hilltop Hall', code: 'LS-HIL', status: 'INACTIVE' })]);
  api.listHolidays.mockResolvedValue([holiday]);
  academy.save.mockResolvedValue(true);
});

describe('Settings: Locations', () => {
  it('lists the locations and works with none', async () => {
    api.listAllCenters.mockResolvedValue([center({ programTypes: ['AFTER_SCHOOL', 'SCHOOL'] }), center({ id: 'c2', name: 'Hilltop Hall', programTypes: ['SCHOOL'] })]);
    renderPage();
    await settle();
    expect(screen.getByText('Riverside Arena')).toBeTruthy();
    expect(screen.getByText('Hilltop Hall')).toBeTruthy();
    expect(screen.getByText('Center, School')).toBeTruthy();
    expect(screen.getByText('School')).toBeTruthy();
    cleanup();
    api.listAllCenters.mockResolvedValue([]);
    renderPage();
    await settle();
    expect(screen.getByText('Locations (0)')).toBeTruthy();
  });

  it('adds a location', async () => {
    api.createCenter.mockResolvedValue(center());
    renderPage();
    await settle();
    await click(screen.getByText('Add Location'));
    await submit(screen.getByLabelText('Location Name'));
    expect(api.createCenter).not.toHaveBeenCalled(); // no name yet
    fireEvent.change(screen.getByLabelText('Location Name'), { target: { value: 'Lakeside Court' } });
    await submit(screen.getByLabelText('Location Name'));
    expect(api.createCenter).toHaveBeenCalledWith(expect.objectContaining({ name: 'Lakeside Court', code: null, programTypes: ['AFTER_SCHOOL'] }));
  });

  it('edits a location and keeps its details that the form does not show', async () => {
    api.listAllCenters.mockResolvedValue([center({ programTypes: ['SCHOOL'], operatingHours: '4 to 8', code: null })]);
    api.updateCenter.mockResolvedValue(center());
    renderPage();
    await settle();
    await pick('Riverside Arena', 'Edit');
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '9840000000' } });
    await submit(screen.getByLabelText('Phone'));
    expect(api.updateCenter).toHaveBeenCalledWith(center().id, expect.objectContaining({
      venueManagerPhone: '9840000000', programTypes: ['SCHOOL'], operatingHours: '4 to 8', capacity: 40, courts: ['Court A'], pinCode: '600001', code: null,
    }));
    expect(api.updateCenter.mock.calls[0][1]).not.toHaveProperty('status');
  });

  it('deactivates and activates only with a reason', async () => {
    api.deactivateCenter.mockResolvedValue(center({ status: 'INACTIVE' }));
    api.activateCenter.mockResolvedValue(center());
    renderPage();
    await settle();
    await pick('Riverside Arena', 'Deactivate');
    await submit(reasonBox());
    expect(api.deactivateCenter).not.toHaveBeenCalled(); // no reason yet
    fireEvent.change(reasonBox(), { target: { value: 'Venue lease ended' } });
    await submit(reasonBox());
    expect(api.deactivateCenter).toHaveBeenCalledWith(center().id, { confirm: true, reason: 'Venue lease ended' });
    await pick('Hilltop Hall', 'Activate');
    expect(dialogButton('Activate')).toBeTruthy();
    fireEvent.change(reasonBox(), { target: { value: 'Reopened' } });
    await submit(reasonBox());
    expect(api.activateCenter).toHaveBeenCalledWith('33333333-3333-4333-8333-333333333333', { confirm: true, reason: 'Reopened' });
  });

  it('shows the server refusal in the popup and keeps it open', async () => {
    api.deactivateCenter.mockRejectedValue(new ApiError(422, { code: 'HAS_ACTIVE_BATCHES', detail: 'Riverside Arena still has open batches.' }));
    renderPage();
    await settle();
    await pick('Riverside Arena', 'Deactivate');
    fireEvent.change(reasonBox(), { target: { value: 'Venue lease ended' } });
    await submit(reasonBox());
    expect(screen.getByRole('alert').textContent).toContain('still has open batches');
    expect(reasonBox()).toBeTruthy();
  });

  it('shows a load error', async () => {
    api.listAllCenters.mockRejectedValue(new ApiError(500, { detail: 'Server unavailable' }));
    renderPage();
    expect(await screen.findByText(/Could not load: Server unavailable/, {}, { timeout: 3000 })).toBeTruthy();
  });
});

describe('Settings: Holidays', () => {
  it('shows the coming holidays apart from the past ones', async () => {
    api.listHolidays.mockResolvedValue([holiday, { ...holiday, id: 'h2', dateFrom: '2099-01-15', dateTo: '2099-01-15', note: 'Pongal' }, { ...holiday, id: 'h3', dateFrom: '2020-01-15', dateTo: '2020-01-15', note: 'Old Pongal' }]);
    renderPage('calendar');
    await settle();
    const card = (title) => within(screen.getByText(title).closest('section'));
    expect(card('Upcoming Holidays').getByText('Pongal')).toBeTruthy();
    expect(card('Past Holidays').getByText('Old Pongal')).toBeTruthy();
  });

  it('removes a holiday only with a reason', async () => {
    api.removeHoliday.mockResolvedValue(null);
    renderPage('calendar');
    await settle();
    await click(screen.getByLabelText('Remove Winter Break'));
    fireEvent.change(reasonBox(), { target: { value: 'Declared by mistake' } });
    await submit(reasonBox());
    expect(api.removeHoliday).toHaveBeenCalledWith(holiday.id, { confirm: true, reason: 'Declared by mistake' });
  });
});

describe('Settings: Academy', () => {
  it('saves the details, with https:// added to the website', async () => {
    renderPage('academy');
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Website'), { target: { value: 'academy.test' } });
    await submit(screen.getByLabelText('Website'));
    expect(academy.save).toHaveBeenCalledWith({ name: 'Little Spartans', tagline: '', phone: '98400 00000', email: 'desk@academy.test', website: 'https://academy.test' });
  });

  it('opens for an old link to a tab that is gone', () => {
    renderPage('brand');
    expect(screen.getByText('Academy Details')).toBeTruthy();
  });
});

describe('Settings: Activity History', () => {
  it('shows changes, and logins in their own list', async () => {
    renderPage('audit');
    expect(screen.getByText('Added holiday: Pongal')).toBeTruthy();
    expect(screen.queryByText('Logged in')).toBeNull();
    fireEvent.change(screen.getByLabelText('Search activity'), { target: { value: 'nothing like this' } });
    expect(screen.getByText('Nothing to show.')).toBeTruthy();
  });
});
