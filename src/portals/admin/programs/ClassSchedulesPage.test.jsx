// Class Schedules page: sessions, batches, coaches and coach availability come from the API (src/services/*),
// never from CrmContext data. Cancel and reschedule carry { confirm: true, reason } (+ the comp-credit choice).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ClassSchedulesPage from './ClassSchedulesPage';
import { ApiError } from '../../../services/http';

const crm = vi.hoisted(() => ({ portal: 'admin', addToast: vi.fn() }));
vi.mock('../../../context/CrmContext', () => ({
  // An empty data object: the page must not need any mock slice.
  useCrm: () => ({ data: {}, addToast: crm.addToast, currentPortal: crm.portal }),
}));

const api = vi.hoisted(() => ({
  listSessions: vi.fn(),
  listAssignments: vi.fn(),
  listLeaveGaps: vi.fn(),
  cancelSession: vi.fn(),
  rescheduleSession: vi.fn(),
  getClassPlan: vi.fn(),
  saveClassDetails: vi.fn(),
  listAllBatches: vi.fn(),
  listAllCoaches: vi.fn(),
  listAllKids: vi.fn(),
  listAllCenters: vi.fn(),
  listAllPrograms: vi.fn(),
  getAvailability: vi.fn(),
  assignCoach: vi.fn(),
  changeAssignment: vi.fn(),
  listReplacements: vi.fn(),
}));
vi.mock('../../../services/sessions', () => ({
  listSessions: api.listSessions, listAssignments: api.listAssignments, listLeaveGaps: api.listLeaveGaps, cancelSession: api.cancelSession, rescheduleSession: api.rescheduleSession,
}));
vi.mock('../../../services/classPlan', () => ({
  getClassPlan: api.getClassPlan, saveClassDetails: api.saveClassDetails, addClasses: vi.fn(), completeClass: vi.fn(), copyDay: vi.fn(), saveDayNote: vi.fn(),
}));
vi.mock('../../../services/batches', () => ({ listAllBatches: api.listAllBatches }));
vi.mock('../../../services/coaches', () => ({ listAllCoaches: api.listAllCoaches }));
vi.mock('../../../services/kids', () => ({ listAllKids: api.listAllKids }));
vi.mock('../../../services/masterData', () => ({ listAllCenters: api.listAllCenters, listAllPrograms: api.listAllPrograms }));
vi.mock('../../../services/assignments', () => ({ getAvailability: api.getAvailability, assignCoach: api.assignCoach, changeAssignment: api.changeAssignment, listReplacements: api.listReplacements }));

const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const TODAY = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`; // the page's own "today"
const SESSION = '11111111-1111-4111-8111-111111111111';
const BATCH = '22222222-2222-4222-8222-222222222222';
const CENTER = '33333333-3333-4333-8333-333333333333';
const COACH_A = '44444444-4444-4444-8444-444444444444';
const COACH_B = '55555555-5555-4555-8555-555555555555';
const COACH_C = '66666666-6666-4666-8666-666666666666';

const session = (over = {}) => ({
  id: SESSION, batchId: BATCH, sessionDate: TODAY,
  // 10:00-11:00 in Asia/Kolkata (UTC+5:30), sent as UTC instants.
  startAt: `${TODAY}T04:30:00.000Z`, endAt: `${TODAY}T05:30:00.000Z`,
  status: 'SCHEDULED', batch: { id: BATCH, name: 'Sunrise Squad' }, center: { id: CENTER, name: 'Riverside Arena' },
  program: { id: 'p1', name: 'Multi-Sport' }, holiday: null, cancelReason: null, ...over,
});
const batch = { id: BATCH, name: 'Sunrise Squad', centerId: CENTER, center: { name: 'Riverside Arena' }, programId: 'p1', program: { name: 'Multi-Sport' }, daysOfWeek: [1, 3], startTime: '10:00', endTime: '11:00', capacity: 12, enrolled: 4, waitlisted: 0, status: 'ACTIVE' };

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><ClassSchedulesPage /></QueryClientProvider>);
};
const click = (el) => act(async () => { fireEvent.click(el); });
const ready = () => screen.findAllByText('Sunrise Squad');
const openMenu = async () => click(screen.getAllByTitle('Session actions')[0]);
const menuItem = async (label) => click(screen.getAllByText(label)[0].closest('button'));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  api.listReplacements.mockResolvedValue([]);
  crm.portal = 'admin';
  api.listSessions.mockResolvedValue([session()]);
  api.listAssignments.mockResolvedValue([{ id: 'as1', role: 'COACH_1', coach: { id: COACH_A, name: 'Coach Asha' }, session: { id: SESSION } }]);
  api.getClassPlan.mockResolvedValue({ details: [], dayNotes: [] });
  api.listLeaveGaps.mockResolvedValue([]);
  api.listAllBatches.mockResolvedValue([batch]);
  api.listAllCoaches.mockResolvedValue([{ id: COACH_A, fullName: 'Coach Asha' }, { id: COACH_B, fullName: 'Coach Bala' }]);
  api.listAllKids.mockResolvedValue([]);
  api.listAllCenters.mockResolvedValue([{ id: CENTER, name: 'Riverside Arena', city: 'Chennai', courts: [], address: '', status: 'ACTIVE' }]);
  api.listAllPrograms.mockResolvedValue([{ id: 'p1', name: 'Multi-Sport' }]);
});

describe('ClassSchedulesPage', () => {
  it('the Admin and the Super Coach are both offered scheduling and copying classes', async () => {
    renderPage();
    await ready();
    expect(screen.getAllByText('Schedule Class Session').length).toBeGreaterThan(0);
    expect(screen.getByText('Duplicate Day')).toBeTruthy();
    cleanup();

    crm.portal = 'super_coach';
    renderPage();
    await ready();
    expect(screen.getAllByText('Schedule Class Session').length).toBeGreaterThan(0);
    expect(screen.getByText('Duplicate Day')).toBeTruthy();
  });

  it('renders the sessions from the API with an empty CrmContext data object, in IST', async () => {
    renderPage();
    expect((await ready()).length).toBeGreaterThan(0);
    expect(api.listSessions).toHaveBeenCalled();
    expect(screen.getAllByText(/10:00 AM/).length).toBeGreaterThan(0);
    expect(screen.queryByText('No Class Sessions Scheduled for this Day')).toBeNull();
  });

  it('a class whose coach went on approved leave says so until someone covers it', async () => {
    api.listAssignments.mockResolvedValue([]);
    api.listLeaveGaps.mockResolvedValue([{ sessionId: SESSION, sessionDate: '2026-12-10', coach: { id: COACH_A, name: 'Coach Asha' } }]);
    renderPage();
    await ready();
    expect((await screen.findAllByText(/Coach Asha on leave – needs replacement/)).length).toBeGreaterThan(0);
  });

  it('renders while loading and the empty state with no sessions', async () => {
    api.listSessions.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByText('No Class Sessions Scheduled for this Day')).toBeTruthy();
    cleanup();
    api.listSessions.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(api.listSessions).toHaveBeenCalled());
    expect(screen.getByText('No Class Sessions Scheduled for this Day')).toBeTruthy();
  });

  it('shows a load error in the page error style', async () => {
    api.listSessions.mockRejectedValue(new ApiError(500, { detail: 'Server unavailable' }));
    renderPage();
    expect((await screen.findByText(/Could not load the class schedule: Server unavailable/)).className).toContain('bg-rose-50');
  });

  it('cancel sends confirm, the typed reason and the comp-credit choice', async () => {
    api.cancelSession.mockResolvedValue({});
    renderPage();
    await ready();
    await openMenu();
    await menuItem('Cancel Class');
    fireEvent.change(screen.getByPlaceholderText(/Reason for cancellation/), { target: { value: 'Coach unwell, pool closed' } });
    await click(screen.getByLabelText('Give enrolled kids a comp credit for this class'));
    await click(screen.getByRole('button', { name: 'Confirm Cancellation' }));
    expect(api.cancelSession).toHaveBeenCalledWith(SESSION, { confirm: true, reason: 'Coach unwell, pool closed', grantCompCredit: true });
  });

  it('cancel without a reason sends nothing and keeps the dialog open', async () => {
    renderPage();
    await ready();
    await openMenu();
    await menuItem('Cancel Class');
    await click(screen.getByRole('button', { name: 'Confirm Cancellation' }));
    expect(api.cancelSession).not.toHaveBeenCalled();
    expect(crm.addToast).toHaveBeenCalledWith(expect.stringMatching(/reason/i), 'error');
    expect(screen.getByRole('button', { name: 'Confirm Cancellation' })).toBeTruthy();
  });

  it('a business-rule refusal on cancel shows the server message', async () => {
    api.cancelSession.mockRejectedValue(new ApiError(422, { code: 'SESSION_NOT_CANCELLABLE', detail: 'Only upcoming scheduled classes can be cancelled.' }));
    renderPage();
    await ready();
    await openMenu();
    await menuItem('Cancel Class');
    fireEvent.change(screen.getByPlaceholderText(/Reason for cancellation/), { target: { value: 'Rain' } });
    await click(screen.getByRole('button', { name: 'Confirm Cancellation' }));
    expect(crm.addToast).toHaveBeenCalledWith('Only upcoming scheduled classes can be cancelled.', 'error');
    expect(screen.getByRole('button', { name: 'Confirm Cancellation' })).toBeTruthy();
  });

  it('reschedule asks for a reason and sends it with the new time', async () => {
    api.rescheduleSession.mockResolvedValue({ from: { id: SESSION }, to: { id: 'new-session' } });
    api.saveClassDetails.mockResolvedValue({});
    renderPage();
    await ready();
    await openMenu();
    await menuItem('Reschedule Session');
    const form = screen.getByRole('button', { name: 'Confirm Reschedule' }).closest('form');
    const start = form.querySelector('input[type="time"]');
    fireEvent.change(start, { target: { value: '16:00' } });
    const end = form.querySelectorAll('input[type="time"]')[1];
    fireEvent.change(end, { target: { value: '17:00' } });
    fireEvent.change(within(form).getByPlaceholderText('Reason (saved in the audit log)'), { target: { value: 'Ground booked for a match' } });
    await act(async () => { fireEvent.submit(form); });
    await waitFor(() => expect(api.rescheduleSession).toHaveBeenCalled());
    expect(api.rescheduleSession).toHaveBeenCalledWith(SESSION, { confirm: true, reason: 'Ground booked for a match', date: TODAY, startTime: '16:00', endTime: '17:00' });
  });

  it('a refused request shows the server 403 message in the replacement drawer', async () => {
    api.getAvailability.mockRejectedValue(new ApiError(403, { code: 'FORBIDDEN', detail: 'You do not have permission to do this.' }));
    renderPage();
    await ready();
    await openMenu();
    await menuItem('Assign Replacement Coach');
    const message = await screen.findByText('You do not have permission to do this.');
    expect(message.closest('div').className).toContain('bg-rose-50');
    expect(api.getAvailability).toHaveBeenCalledWith(SESSION);
  });

  it('Super Coach: replacement options come from the server availability (leave, clashes)', async () => {
    crm.portal = 'super_coach';
    api.getAvailability.mockResolvedValue([
      { coachId: COACH_A, code: 'C1', name: 'Coach Asha', free: false, onLeave: false, role: 'COACH_1', busyWith: null },
      { coachId: COACH_B, code: 'C2', name: 'Coach Bala', free: true, onLeave: true, role: null, busyWith: null },
      { coachId: COACH_C, code: 'C3', name: 'Coach Chitra', free: true, onLeave: false, role: null, busyWith: null },
    ]);
    renderPage();
    await ready();
    await openMenu();
    await menuItem('Assign Replacement Coach');
    expect(await screen.findByText(/Coach Bala \(On Leave \(Approved\)\)/)).toBeTruthy();
    expect(screen.getByText(/Coach Chitra — Available/)).toBeTruthy();
  });

  it('Admin: a class whose coach is on leave gets a replacement for that class only, with no reason', async () => {
    api.listAssignments.mockResolvedValue([]);
    api.listLeaveGaps.mockResolvedValue([{ sessionId: SESSION, sessionDate: TODAY, coach: { id: COACH_A, name: 'Coach Asha' } }]);
    api.getAvailability.mockResolvedValue([
      { coachId: COACH_A, code: 'C1', name: 'Coach Asha', free: true, onLeave: true, role: null, busyWith: null },
      { coachId: COACH_C, code: 'C3', name: 'Coach Chitra', free: true, onLeave: false, role: null, busyWith: null },
    ]);
    api.assignCoach.mockResolvedValue({ created: 1, alreadyAssigned: 0, skipped: 0 });
    renderPage();
    await ready();
    await openMenu();
    expect(screen.queryByText('Assign Coach')).toBeNull();
    await menuItem('Assign Replacement Coach');
    expect(await screen.findByText('Coach Asha is on leave for this class')).toBeTruthy();
    const select = (await screen.findByText(/Coach Chitra — Available/)).closest('select');
    expect(screen.queryByRole('checkbox', { name: /8 weeks/ })).toBeNull();
    expect(screen.queryByText('Reason for Replacement *')).toBeNull();
    fireEvent.change(select, { target: { value: COACH_C } });
    await act(async () => { fireEvent.submit(select.closest('form')); });
    await waitFor(() => expect(api.assignCoach).toHaveBeenCalled());
    expect(api.assignCoach.mock.calls[0][0]).toMatchObject({ coachId: COACH_C, role: 'COACH_1', sessionIds: [SESSION] });
  });

  it('Super Coach: a class without a coach gets one, for this class or the batch for 8 weeks, with no reason', async () => {
    crm.portal = 'super_coach';
    api.listAssignments.mockResolvedValue([]);
    api.getAvailability.mockResolvedValue([{ coachId: COACH_C, code: 'C3', name: 'Coach Chitra', free: true, onLeave: false, role: null, busyWith: null }]);
    api.assignCoach.mockResolvedValue({ created: 12, alreadyAssigned: 0, skipped: 0 });
    renderPage();
    await ready();
    await openMenu();
    await menuItem('Assign Coach');
    const select = (await screen.findByText(/Coach Chitra — Available/)).closest('select');
    expect(screen.queryByText('Reason for Replacement *')).toBeNull();
    fireEvent.change(select, { target: { value: COACH_C } });
    await click(screen.getByRole('checkbox', { name: /8 weeks/ }));
    await act(async () => { fireEvent.submit(select.closest('form')); });
    await waitFor(() => expect(api.assignCoach).toHaveBeenCalled());
    const body = api.assignCoach.mock.calls[0][0];
    expect(body).toMatchObject({ coachId: COACH_C, role: 'COACH_1', batchId: BATCH, from: TODAY });
    expect((new Date(body.to) - new Date(body.from)) / 86400000).toBe(56);
    expect(api.changeAssignment).not.toHaveBeenCalled();
  });

  it('Super Coach: the replacement history comes from the server and Revoke puts the original coach back', async () => {
    crm.portal = 'super_coach';
    api.listReplacements.mockResolvedValue([{
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaabc123', sessionId: SESSION, sessionDate: TODAY, startAt: `${TODAY}T04:30:00.000Z`, endAt: `${TODAY}T05:30:00.000Z`,
      batchName: 'Sunrise Squad', centerName: 'Riverside Arena', originalCoach: { id: COACH_A, name: 'Coach Asha' }, replacementCoach: { id: COACH_B, name: 'Coach Bala' },
      reason: 'Asha unwell', assignedByName: 'Meera', assignedAt: `${TODAY}T03:00:00.000Z`, assignmentId: 'as1', attended: false, status: 'ACTIVE',
    }]);
    api.changeAssignment.mockResolvedValue({});
    renderPage();
    await ready();
    await click(screen.getByRole('button', { name: /Replacement History/ }));
    expect(await screen.findByText(/Asha unwell/)).toBeTruthy();
    await click(screen.getByRole('button', { name: 'Revoke Cover' }));
    const reason = screen.getByPlaceholderText('Reason for revoking replacement...');
    fireEvent.change(reason, { target: { value: 'Asha is back' } });
    await click(screen.getByRole('button', { name: 'Confirm Revocation' }));
    await waitFor(() => expect(api.changeAssignment).toHaveBeenCalledWith('as1', { coachId: COACH_A, confirm: true, reason: 'Asha is back' }));
  });
});
