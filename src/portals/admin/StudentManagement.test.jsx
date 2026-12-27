// Enrol Kid (Add Student): no consent is asked and none is sent (K-10), and a kid outside the age band needs a reason (K-23). The network is mocked at fetch,
// so the real services and the Idempotency-Key logic (src/services/http.js) run.
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StudentManagement from './StudentManagement';
import { useKidsApi } from '../../features/people/useKidsApi';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const toast = vi.fn();
vi.mock('../../context/CrmContext', () => ({
  useCrm: () => ({ data: {}, focusedRecord: null, setFocusedRecord: vi.fn(), addToast: toast }),
}));

const CENTER = { id: '11111111-1111-4111-8111-111111111111', name: 'Riverside Arena' };
const PROGRAM = { id: '22222222-2222-4222-8222-222222222222', name: 'Multi-Sport' };
const BATCH = {
  id: '33333333-3333-4333-8333-333333333333', name: 'Sunrise Squad', centerId: CENTER.id, programId: PROGRAM.id,
  center: { name: CENTER.name }, program: { name: PROGRAM.name }, capacity: 12, daysOfWeek: [1, 3], startTime: '10:00', endTime: '11:00',
};

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
let postAnswer;
let kidRows = [];
const posts = () => fetch.mock.calls.filter(([, init]) => init?.method === 'POST');
const lastBody = () => JSON.parse(posts().at(-1)[1].body);

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><StudentManagement /></QueryClientProvider>);
};
const field = (labelText) => screen.getByText(labelText).parentElement.querySelector('input, select');
/** The options of a dropdown field (kept hidden in the field's box). */
const optionsOf = (labelText) => screen.getByText(labelText).parentElement.querySelectorAll('option');
const submit = () => act(async () => { fireEvent.submit(screen.getByRole('button', { name: /Confirm Enrollment|Saving/ }).closest('form')); });

async function openAndFill(childName = 'Asha Kumar') {
  renderPage();
  await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/batches?status=ACTIVE'), expect.anything()));
  await act(async () => { fireEvent.click(screen.getAllByText('Enrol Kid')[0].closest('button')); });
  await waitFor(() => expect(optionsOf('Academy Center *').length).toBeGreaterThan(0));
  await waitFor(() => expect(optionsOf('Sport Program *').length).toBeGreaterThan(0));
  fireEvent.change(field('Sport Program *'), { target: { value: PROGRAM.name } });
  fireEvent.change(field('Academy Center *'), { target: { value: CENTER.name.toUpperCase() } });
  await waitFor(() => expect(optionsOf('Training Batch *').length).toBeGreaterThan(1));
  fireEvent.change(field('Kid Full Name *'), { target: { value: childName } });
  fireEvent.change(field('Date of Birth *'), { target: { value: '2019-05-10' } });
  fireEvent.change(field('Training Batch *'), { target: { value: BATCH.id } });
  fireEvent.change(field('Parent / Guardian Name *'), { target: { value: 'Meera Kumar' } });
  fireEvent.change(field('Parent Phone Number *'), { target: { value: '+91 98400 12345' } });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  toast.mockClear();
  window.history.replaceState({}, '', '/');
  kidRows = [];
  postAnswer = () => json(201, { id: '44444444-4444-4444-8444-444444444444', code: 'LS-2026-0001' });
  vi.stubGlobal('fetch', vi.fn((url, init = {}) => {
    if (init.method === 'POST') return postAnswer(JSON.parse(init.body));
    if (url.includes('/kids?')) return json(200, { items: kidRows, total: kidRows.length, page: 1, limit: 100 });
    if (url.includes('/centers')) return json(200, { items: [CENTER], total: 1, page: 1, limit: 100 });
    if (url.includes('/programs')) return json(200, { items: [PROGRAM], total: 1, page: 1, limit: 100 });
    if (url.includes('/batches')) return json(200, { items: [BATCH], total: 1, page: 1, limit: 100 });
    return json(200, { items: [], total: 0 });
  }));
});

describe('StudentManagement: enrol', () => {
  it('no consent box is shown, and none is sent as given', async () => {
    await openAndFill('Asha Kumar');
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(lastBody()).not.toHaveProperty('consent');
    expect(lastBody().enrolment).not.toHaveProperty('ageBandOverrideReason');
  });

  it('a double click sends one request', async () => {
    let release;
    postAnswer = () => new Promise((resolve) => { release = () => resolve(json(201, { id: 'x', code: 'LS-2026-0002' })); });
    await openAndFill('Double Click Kid');
    await submit();
    await submit();
    expect(posts()).toHaveLength(1);
    await act(async () => { release(); });
  });
});

describe('StudentManagement: age band (K-23)', () => {
  const outside = () => json(422, {
    status: 422, code: 'OUTSIDE_AGE_BAND', detail: 'The kid is outside this program’s age band.',
    errors: { ageMonths: 50, minAgeMonths: 60, maxAgeMonths: 120 },
  });

  it('OUTSIDE_AGE_BAND shows the numbers and the reason input; the retry sends ageBandOverrideReason with a new key', async () => {
    postAnswer = (body) => (body.enrolment.ageBandOverrideReason ? json(201, { id: 'y', code: 'LS-2026-0003' }) : outside());
    await openAndFill('Young Kid');
    expect(screen.queryByText('Reason for enrolling outside the age band *')).toBeNull();
    await submit();
    expect(await screen.findByText(/Age 50 months; band 60–120 months/)).toBeTruthy();
    fireEvent.change(field('Reason for enrolling outside the age band *'), { target: { value: 'Sibling already in this batch' } });
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(lastBody().enrolment.ageBandOverrideReason).toBe('Sibling already in this batch');
    const [first, second] = posts().map(([, init]) => init.headers['Idempotency-Key']);
    expect(first).toBeTruthy();
    expect(second).not.toBe(first);
  });

  it('a reason shorter than 3 characters: the server message shows again', async () => {
    postAnswer = () => outside();
    await openAndFill('Short Reason Kid');
    await submit();
    await screen.findByText('Reason for enrolling outside the age band *');
    fireEvent.change(field('Reason for enrolling outside the age band *'), { target: { value: 'ok' } });
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(lastBody().enrolment.ageBandOverrideReason).toBe('ok');
    expect(screen.getByText(/outside this program’s age band/)).toBeTruthy();
  });
});

// One row of GET /kids. `phase` null = no current enrolment.
const kid = (code, firstName, phase, centerName = CENTER.name) => ({
  id: `0000000${code.slice(-1)}-0000-4000-8000-000000000000`, code, firstName, lastName: null, gender: 'FEMALE', ageMonths: 84,
  specialNeeds: false, flags: [], primaryGuardian: { name: 'Meera Kumar', phoneE164: '+919840012345' },
  current: phase && {
    id: `e000000${code.slice(-1)}-0000-4000-8000-000000000000`, phase, termNo: 1, sessionsTotal: 12, sessionsLeft: 6,
    program: { id: PROGRAM.id, name: PROGRAM.name }, center: { id: CENTER.id, name: centerName }, batch: { id: BATCH.id, name: BATCH.name },
    startDate: '2026-11-01', firstSessionDate: '2026-11-02', endDate: '2027-01-30', endingSoon: false, ageBandOverrideReason: null,
    paymentNote: null, withdrawnOn: null, withdrawReason: null, renewalOfId: null, renewedById: null, version: 1,
  },
});
const kpi = (label) => screen.getByText(label).nextElementSibling.textContent.trim();

describe('StudentManagement: status and KPI counts', () => {
  beforeEach(() => {
    kidRows = [kid('LS-2026-0001', 'Asha', 'RUNNING'), kid('LS-2026-0002', 'Bala', 'ENDED'), kid('LS-2026-0003', 'Chitra', null), kid('LS-2026-0004', 'Divya', 'UPCOMING')];
  });

  it('a kid with no enrolment counts as Inactive; RUNNING/UPCOMING are Active, ENDED is Inactive', async () => {
    renderPage();
    await screen.findAllByText('Chitra');
    await waitFor(() => expect(kpi('Total Kids')).toBe('4'));
    await waitFor(() => expect(kpi('Active Kids')).toBe('2'));
    await waitFor(() => expect(kpi('Inactive Kids')).toBe('2'));
  });

  it('a kid with no enrolment shows "Not enrolled" (edit form status)', async () => {
    renderPage();
    await screen.findAllByText('Chitra');
    const row = screen.getAllByText('Chitra')[0].closest('tr');
    await act(async () => { fireEvent.click(row.querySelector('[aria-label^="Actions for"]')); });
    await act(async () => { fireEvent.click(screen.getByText('Edit Kid')); });
    expect(await screen.findByDisplayValue('Not enrolled')).toBeTruthy();
  });
});

describe('StudentManagement: search by centre name (no hard-coded centre codes)', () => {
  const search = (q) => fireEvent.change(screen.getByPlaceholderText(/Search by Kid ID/), { target: { value: q } });
  const shown = (name) => screen.queryAllByText(name).some((el) => el.closest('tr'));

  beforeEach(() => {
    kidRows = [kid('LS-2026-0001', 'Asha', 'RUNNING', 'Kilpauk'), kid('LS-2026-0002', 'Bala', 'RUNNING', 'Riverside Arena')];
  });

  it('finds the kid by the centre name from the API, case-insensitively', async () => {
    renderPage();
    await screen.findAllByText('Asha');
    search('kilPAUK');
    expect(shown('Asha')).toBe(true);
    expect(shown('Bala')).toBe(false);
    search('riverside');
    expect(shown('Bala')).toBe(true);
    expect(shown('Asha')).toBe(false);
  });

  it('a code from the old hard-coded centre map finds nothing new', async () => {
    renderPage();
    await screen.findAllByText('Asha');
    search('KLP');
    expect(shown('Asha')).toBe(false);
    expect(shown('Bala')).toBe(false);
  });

  it('still finds by kid code, name and parent', async () => {
    renderPage();
    await screen.findAllByText('Asha');
    search('2026-0002');
    expect(shown('Bala')).toBe(true);
    expect(shown('Asha')).toBe(false);
    search('meera');
    expect(shown('Asha') && shown('Bala')).toBe(true);
  });
});

describe('StudentManagement: no mock attendance', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/portals/admin/StudentManagement.jsx'), 'utf8');

  it('does not read data.attendanceRecords (the dead inline profile modal is gone)', () => {
    expect(source).not.toMatch(/attendanceRecords/);
    expect(source).not.toMatch(/View Student Profile Modal/);
  });

  it('takes no data slice from CrmContext', () => {
    expect(source).not.toMatch(/const \{[^}]*data[^}]*\} = useCrm\(\)/);
  });

  it('opening a profile shows StudentProfileView (the only profile view)', async () => {
    kidRows = [kid('LS-2026-0001', 'Asha', 'RUNNING')];
    renderPage();
    await screen.findAllByText('Asha');
    const row = screen.getAllByText('Asha')[0].closest('tr');
    await act(async () => { fireEvent.click(row.querySelector('[aria-label^="Actions for"]')); });
    await act(async () => { fireEvent.click(screen.getByText('View Profile')); });
    expect(await screen.findByText('Overview')).toBeTruthy();
    expect(new URLSearchParams(window.location.search).get('kid')).toBe('LS-2026-0001');
  });

  it('a link with the Kid ID opens that profile, and Back to Kids returns to the list', async () => {
    kidRows = [kid('LS-2026-0001', 'Asha', 'RUNNING'), kid('LS-2026-0002', 'Bala', 'RUNNING')];
    window.history.replaceState({}, '', '/?view=people&subTab=students&kid=LS-2026-0002');
    renderPage();
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Kid Profile');
    expect(await screen.findByRole('heading', { level: 1, name: 'Bala' })).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Program' })); });
    expect(window.location.search).toContain('&kid=LS-2026-0002&kidTab=program');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Back to Kids' })); });
    expect(await screen.findByText('Asha')).toBeTruthy();
    expect(window.location.search).toBe('?view=people&subTab=students');
  });

  it('a link with an unknown Kid ID says so', async () => {
    window.history.replaceState({}, '', '/?view=people&kid=LS-2026-0099');
    renderPage();
    expect(await screen.findByText('No kid with the ID LS-2026-0099.')).toBeTruthy();
  });
});
