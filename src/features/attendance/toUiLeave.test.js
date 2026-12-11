// Leave rows show short codes and a readable time, never the server's UUIDs or raw timestamps.
import { describe, expect, it } from 'vitest';
import { toUiLeave } from './useCoachRegisterApi';

const leave = {
  id: '01a260fa-8a08-7232-93dd-f097ccf4e481', coach: { id: '01a260db-416e-7591-a92f-517b4be6a288', code: 'COACH-0001', name: 'Ravi Kumar' },
  dateFrom: '2026-12-21', dateTo: '2026-12-22', leaveType: 'FULL_DAY', half: null, reason: 'Family function', status: 'PENDING_SUPER_COACH',
  createdAt: '2026-12-10T17:22:41.801Z', scAt: null, adminAt: null,
};

describe('toUiLeave', () => {
  it('adds a short request code, the coach code and a readable submitted time', () => {
    const row = toUiLeave(leave);
    expect(row.code).toBe('LV-F4E481');
    expect(row.coachCode).toBe('COACH-0001');
    expect(row.appliedOnLabel).toContain('Dec 2026');
    expect(row.appliedOnLabel).not.toContain('T17');
  });

  it('keeps the server keys for the actions', () => {
    const row = toUiLeave(leave);
    expect(row.id).toBe(leave.id);
    expect(row.coachId).toBe(leave.coach.id);
  });
});
