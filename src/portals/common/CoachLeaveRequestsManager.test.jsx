// F-11: the leave form's submit button is disabled while the request is pending, so a double click
// cannot send a second request; it is enabled again when the answer arrives.
import { act, cleanup, fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CoachLeaveRequestsManager from './CoachLeaveRequestsManager';

let finish;
const apply = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
const review = vi.fn(async () => ({ success: true }));
let requests = [];
const render = (ui) => rtlRender(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

vi.mock('../../context/CrmContext', () => ({
  useCrm: () => ({
    data: { coaches: [], locations: [{ id: 'c1', name: 'KK Nagar' }], coachLeaves: [] },
    applyCoachLeave: vi.fn(), reviewCoachLeave: vi.fn(), resubmitCoachLeave: vi.fn(), deleteCoachLeave: vi.fn(),
    addToast: vi.fn(), currentUser: { id: 'u1', name: 'Coach Karthik', role: 'coach' }, currentPortal: 'coach',
  }),
}));
vi.mock('../../features/attendance/useCoachRegisterApi', () => ({
  useCoachLeaveApi: () => ({ requests, apply, decide: vi.fn(), review, resubmit: vi.fn(), withdraw: vi.fn() }),
}));
vi.mock('../../services/coaches', () => ({
  listAllCoaches: async () => [
    { id: 'uuid-ravi', userId: 'u-ravi', code: 'COACH-0001', fullName: 'Ravi Kumar', status: 'ACTIVE' },
    { id: 'uuid-old', userId: 'u-old', code: 'COACH-0009', fullName: 'Old Coach', status: 'LEFT' },
  ],
}));

afterEach(() => { cleanup(); apply.mockClear(); review.mockClear(); requests = []; });

describe('CoachLeaveRequestsManager leave form', () => {
  it('disables Submit while the request is pending and sends it once', async () => {
    render(<CoachLeaveRequestsManager mode="coach" coachProfile={{ id: 'COA-1', name: 'Coach Karthik', center: 'KK Nagar' }} />);
    fireEvent.click(screen.getByRole('button', { name: /apply for leave/i }));
    fireEvent.change(screen.getByPlaceholderText(/state the reason/i), { target: { value: 'Family function' } });
    const submit = screen.getByRole('button', { name: /submit leave request/i });
    expect(submit.disabled).toBe(false);

    fireEvent.click(submit);
    expect(submit.disabled).toBe(true);
    fireEvent.click(submit); // double click while pending
    expect(apply).toHaveBeenCalledTimes(1);

    await act(async () => finish({ success: false }));
    expect(submit.disabled).toBe(false);
  });
});

describe('CoachLeaveRequestsManager apply button', () => {
  it('is offered to a coach and the Super Coach, not the Admin', () => {
    render(<CoachLeaveRequestsManager mode="admin" />);
    expect(screen.queryByRole('button', { name: /apply for leave/i })).toBeNull();
    cleanup();
    render(<CoachLeaveRequestsManager mode="super_coach" />);
    expect(screen.getByRole('button', { name: /apply for leave/i })).toBeTruthy();
  });
});

describe('CoachLeaveRequestsManager, the Super Coach (LV-03, LV-08)', () => {
  it('asks leave for an active coach picked from the server list, by their server id', async () => {
    apply.mockImplementationOnce(async () => ({ success: true }));
    render(<CoachLeaveRequestsManager mode="super_coach" />);
    fireEvent.click(screen.getByRole('button', { name: /apply for leave/i }));
    fireEvent.click(screen.getByRole('button', { name: /select coach/i }));
    await waitFor(() => expect(screen.getByText('Ravi Kumar')).toBeTruthy());
    expect(screen.queryByText('Old Coach')).toBeNull(); // left the academy
    fireEvent.click(screen.getByText('Ravi Kumar'));
    fireEvent.change(screen.getByPlaceholderText(/reason/i), { target: { value: 'Called in sick' } });
    fireEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
    expect(apply.mock.calls[0][0]).toMatchObject({ forCoachId: 'uuid-ravi', leaveType: 'Full Day', reason: 'Called in sick' });
  });

  it('approves a waiting leave from the three-dot menu: the final answer, sent as APPROVE', async () => {
    requests = [{ id: 'l1', code: 'LV-000001', coachId: 'uuid-ravi', coachCode: 'COACH-0001', coachName: 'Ravi Kumar', startDate: '2026-12-20', endDate: '2026-12-21', leaveType: 'Full Day', reason: 'Family function', status: 'Pending Super Coach Review', appliedOn: '2026-12-18T05:00:00Z' }];
    render(<CoachLeaveRequestsManager mode="super_coach" />);
    expect(screen.getByText('2 Days')).toBeTruthy();
    fireEvent.click(screen.getByText('Ravi Kumar').closest('tr').querySelector('td:last-child button'));
    for (const label of ['View Details', 'Approve', 'Send to Admin', 'Reject']) expect(screen.getByRole('button', { name: label })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Approval' }));
    await waitFor(() => expect(review).toHaveBeenCalledWith('l1', { decision: 'APPROVE', comment: '' }));
  });

  it('offers no decision on a leave that is no longer waiting for them', () => {
    requests = [{ id: 'l2', code: 'LV-000002', coachId: 'uuid-ravi', coachCode: 'COACH-0001', coachName: 'Ravi Kumar', startDate: '2026-12-20', endDate: '2026-12-20', leaveType: 'Full Day', reason: 'x', status: 'Approved', appliedOn: '2026-12-18T05:00:00Z' }];
    render(<CoachLeaveRequestsManager mode="super_coach" />);
    fireEvent.click(screen.getByText('Ravi Kumar').closest('tr').querySelector('td:last-child button'));
    expect(screen.getByRole('button', { name: 'View Details' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });
});
