// F-11: the leave form's submit button is disabled while the request is pending, so a double click
// cannot send a second request; it is enabled again when the answer arrives.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CoachLeaveRequestsManager from './CoachLeaveRequestsManager';

let finish;
const apply = vi.fn(() => new Promise((resolve) => { finish = resolve; }));

vi.mock('../../context/CrmContext', () => ({
  useCrm: () => ({
    data: { coaches: [], locations: [{ id: 'c1', name: 'KK Nagar' }], coachLeaves: [] },
    applyCoachLeave: vi.fn(), reviewCoachLeave: vi.fn(), resubmitCoachLeave: vi.fn(), deleteCoachLeave: vi.fn(),
    addToast: vi.fn(), currentUser: { id: 'u1', name: 'Coach Karthik', role: 'coach' }, currentPortal: 'coach',
  }),
}));
vi.mock('../../features/attendance/useCoachRegisterApi', () => ({
  useCoachLeaveApi: () => ({ requests: [], apply, decide: vi.fn(), review: vi.fn(), resubmit: vi.fn(), withdraw: vi.fn() }),
}));

afterEach(() => { cleanup(); apply.mockClear(); });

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
  it('is offered to a coach only', () => {
    for (const mode of ['admin', 'super_coach']) {
      render(<CoachLeaveRequestsManager mode={mode} />);
      expect(screen.queryByRole('button', { name: /apply for leave/i }), mode).toBeNull();
      cleanup();
    }
  });
});
