// Coach portal: the coach's own data comes from the API only. The network is mocked at fetch, so the real
// services and hooks run; CrmContext only supplies navigation, the signed-in user and toasts.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CoachPortalView from './CoachPortalView';

const toast = vi.fn();
let view = 'dashboard';
vi.mock('../../context/CrmContext', () => ({
  useCrm: () => ({
    currentView: view, setCurrentView: vi.fn(), activeSubTab: null, setActiveSubTab: vi.fn(), currentPortal: 'coach',
    currentUser: { id: 'u-coach', name: 'Karthik Raja', role: 'coach' }, data: {}, addToast: toast, addNotification: vi.fn(),
  }),
}));

const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); };
const at = (date, hhmm) => new Date(`${date}T${hhmm}:00+05:30`).toISOString();
const COACH = { id: 'c0000000-0000-4000-8000-000000000001', code: 'CO-0001', name: 'Karthik Raja', status: 'ACTIVE', email: null, phoneE164: null };
const named = (id, name) => ({ id, name });
const BATCH = named('b0000000-0000-4000-8000-000000000001', 'Sunrise Squad');
const CENTER = { ...named('d0000000-0000-4000-8000-000000000001', 'Riverside Arena') };
const PROGRAM = named('e0000000-0000-4000-8000-000000000001', 'Multi-Sport');
const session = (id, offset, status = 'SCHEDULED') => ({
  id, sessionDate: day(offset), startAt: at(day(offset), '17:00'), endAt: at(day(offset), '18:00'), status,
  batch: BATCH, center: CENTER, program: PROGRAM, origin: 'PLAN', holiday: null, cancelReason: null, compCreditGranted: false,
});
const S1 = session('a0000000-0000-4000-8000-000000000001', 1);
const kidRow = (n, name, kind, status = 'UNMARKED') => ({
  enrolmentId: `f000000${n}-0000-4000-8000-000000000000`, childId: `9000000${n}-0000-4000-8000-000000000000`, code: `LS-2026-000${n}`, name, kind,
  profile: { dob: '2019-05-10', gender: 'FEMALE', specialNeeds: false, parentName: 'Meera', parentPhone: null },
  status, attendanceId: null, approvalStatus: null, markedAt: null, overridden: false,
});
const leave = (n, status) => ({
  id: `7000000${n}-0000-4000-8000-000000000000`, coach: { id: COACH.id, code: COACH.code, name: COACH.name }, dateFrom: day(3), dateTo: day(3),
  leaveType: 'FULL_DAY', half: null, reason: 'Family function', status, createdAt: new Date().toISOString(),
});

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
let routes;
function setRoutes(extra = {}) {
  routes = {
    sessions: [S1],
    rosters: { [S1.id]: [kidRow(1, 'Asha', 'REGULAR')] },
    leaves: [],
    ...extra,
  };
}
const roster = (s) => ({ session: s, canMark: true, lockedReason: null, summary: { total: 0, present: 0, absent: 0, unmarked: 0 }, rows: routes.rosters[s.id] || [] });

const renderPortal = (v = 'dashboard') => {
  view = v;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><CoachPortalView /></QueryClientProvider>);
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
beforeEach(() => {
  toast.mockClear();
  setRoutes();
  vi.stubGlobal('fetch', vi.fn((url, init = {}) => {
    const u = String(url);
    if (init.method && init.method !== 'GET') return json(200, { ok: true });
    if (u.includes('/coaches?') || u.endsWith('/coaches')) return json(200, { items: [COACH], total: 1, page: 1, limit: 100 });
    if (u.includes('/coach-assignments?')) return json(200, { items: routes.sessions.map((s, i) => ({ id: `ab00000${i}-0000-4000-8000-000000000000`, role: 'COACH_1', status: 'ACTIVE', coach: { id: COACH.id, name: COACH.name }, session: s })) });
    const r = u.match(/\/sessions\/([0-9a-f-]+)\/roster/);
    if (r) return json(200, roster(routes.sessions.find((s) => s.id === r[1]) || S1));
    if (u.includes('/coach-leaves')) return json(200, { items: routes.leaves });
    if (u.includes('/evaluations/my-performance')) return json(200, { submitted: 0, confirmed: 0, returned: 0, averageScore: null });
    return json(200, { items: [], total: 0 });
  }));
});

const SRC = readFileSync(resolve(process.cwd(), 'src/portals/coach/CoachPortalView.jsx'), 'utf8');

describe('CoachPortalView: no CrmContext data actions', () => {
  it('takes none of the old mock actions from useCrm()', () => {
    const block = SRC.match(/const \{([^}]*)\} = useCrm\(\);/)[1];
    for (const old of ['applyLeave', 'applyCoachLeave', 'checkInCoach', 'checkOutCoach', 'hasSavedStudentAttendanceToday', 'getCoachTodayAttendance', 'completeClassSchedule', 'submitEvaluation']) {
      expect(block).not.toMatch(new RegExp(`\b${old}\b`));
    }
    expect(SRC).not.toMatch(/filterStudentsForAttendance|getSavedAttendanceRecord|handleSaveCoachAttendance|handleSaveEvaluation|handleToggleTimerPause/);
  });

  it('renders the dashboard from the API', async () => {
    renderPortal('dashboard');
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/coach-assignments?'), expect.anything()));
    await act(async () => {});
    expect(toast).not.toHaveBeenCalledWith(expect.anything(), 'error');
  });
});

describe('CoachPortalView: pending leave count comes from the API', () => {
  beforeEach(() => setRoutes({ leaves: [leave(1, 'PENDING_SUPER_COACH'), leave(2, 'PENDING_ADMIN'), leave(3, 'APPROVED'), leave(4, 'REJECTED')] }));

  it('counts the requests waiting for the Super Coach or the Admin on the Leave Requests tab', async () => {
    renderPortal('attendance');
    expect(await screen.findByText('Leave Requests (2)')).toBeTruthy();
  });

  it('shows no count when nothing is pending', async () => {
    setRoutes({ leaves: [leave(3, 'APPROVED')] });
    renderPortal('attendance');
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/coach-leaves'), expect.anything()));
    await act(async () => {});
    expect(screen.getByText('Leave Requests')).toBeTruthy();
  });
});
