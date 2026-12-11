// The coach's own attendance register comes from the server, not from CrmContext sample data.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CoachAttendanceCalendar from './CoachAttendanceCalendar';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';

vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ currentPortal: 'coach', addToast: vi.fn() }) }));

const json = (body) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('CoachAttendanceCalendar for a coach', () => {
  it('shows the check-ins the server returns', async () => {
    const today = todayLocalIso();
    const row = {
      session: { id: 's1', sessionDate: today, center: { name: 'KK Nagar' } }, coach: { id: 'c-uuid', name: 'Ravi Kumar' },
      status: 'PRESENT', checkInAt: `${today}T04:30:00.000Z`, checkOutAt: null,
    };
    const fetch = vi.fn((url) => {
      const path = String(url);
      if (path.includes('/coach-attendance?')) return json({ items: [row] });
      if (path.includes('/coaches')) return json({ items: [{ id: 'c-uuid', fullName: 'Ravi Kumar' }], total: 1 });
      return json({ items: [], total: 0 });
    });
    vi.stubGlobal('fetch', fetch);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><CoachAttendanceCalendar portalRole="coach" defaultCoachId="c-uuid" /></QueryClientProvider>);
    await waitFor(() => expect(screen.getAllByText(/Ravi Kumar/).length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getAllByText(/10:00 am/i).length).toBeGreaterThan(0));
    expect(fetch.mock.calls.some(([url]) => String(url).includes('/coach-attendance?'))).toBe(true);
  });
});
