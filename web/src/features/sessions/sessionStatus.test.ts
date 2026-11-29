import { describe, expect, it } from 'vitest';
import { statusInfo } from './sessionStatus';

const base = { origin: 'REGULAR' as const, holiday: null, rescheduledTo: null };

describe('statusInfo', () => {
  it('plain scheduled sessions have no tag', () => {
    expect(statusInfo({ ...base, status: 'SCHEDULED' })).toMatchObject({ label: '', icon: null, strike: false });
  });

  it('every other state carries a text label and an icon (never colour alone)', () => {
    for (const status of ['HOLIDAY', 'CANCELLED', 'RESCHEDULED', 'COMPLETED'] as const) {
      const info = statusInfo({ ...base, status });
      expect(info.label).not.toBe('');
      expect(info.icon).not.toBeNull();
    }
  });

  it('names the holiday reason and strikes through cancelled and moved sessions', () => {
    expect(statusInfo({ ...base, status: 'HOLIDAY', holiday: { id: 'h', reason: 'RAIN', note: null } }).label).toBe('Holiday · Rain');
    expect(statusInfo({ ...base, status: 'CANCELLED' }).strike).toBe(true);
    expect(statusInfo({ ...base, status: 'RESCHEDULED' }).strike).toBe(true);
  });

  it('marks sessions created by a reschedule', () => {
    expect(statusInfo({ ...base, status: 'SCHEDULED', origin: 'RESCHEDULE' }).label).toBe('Moved session');
  });
});
