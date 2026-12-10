// Super Coach portal: its data comes from the API only. CrmContext supplies navigation, the user and toasts.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SuperCoachPortalView from './SuperCoachPortalView';

const toast = vi.fn();
vi.mock('../../context/CrmContext', () => ({
  useCrm: () => ({
    currentView: 'dashboard', setCurrentView: vi.fn(), activeSubTab: null, setActiveSubTab: vi.fn(), currentPortal: 'super_coach',
    currentUser: { id: 'u-sc', name: 'Anita Rao', role: 'super_coach' }, addToast: toast, addNotification: vi.fn(), data: {},
  }),
}));

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
beforeEach(() => {
  toast.mockClear();
  vi.stubGlobal('fetch', vi.fn((url) => {
    const u = String(url);
    if (u.includes('/coach-assignments/summary')) return json(200, { coaches: [] });
    return json(200, { items: [], total: 0, page: 1, limit: 100 });
  }));
});

const SRC = readFileSync(resolve(process.cwd(), 'src/portals/supercoach/SuperCoachPortalView.jsx'), 'utf8');

describe('SuperCoachPortalView', () => {
  it('renders the dashboard from the API', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><SuperCoachPortalView /></QueryClientProvider>);
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/centers'), expect.anything()));
    await act(async () => {});
    expect(screen.getByText('Dashboard')).toBeTruthy();
  });

  it('takes no sample data or mock schedule actions from useCrm()', () => {
    const block = SRC.match(/const \{([^}]*)\} = useCrm\(\);/)[1];
    expect(block).not.toMatch(/\bdata\b|reassignScheduleCoach|createClassSchedule|updateClassSchedule|cancelClassSchedule/);
    expect(SRC).not.toMatch(/crmData|handleCreateScheduleSubmit|handleSaveReassign|handleEditScheduleSubmit|handleCancelScheduleSubmit/);
  });
});
