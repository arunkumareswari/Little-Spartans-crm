// Enrol New Kid (Add Student): the data-processing consent sent to POST /kids is only what the admin ticked
// (K-10, DPDP Act 2023), and a kid outside the age band needs a reason (K-23). The network is mocked at fetch,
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
const consentBox = () => screen.getByLabelText(/Parent has signed the data-processing consent form/);
const submit = () => act(async () => { fireEvent.submit(screen.getByRole('button', { name: /Confirm Enrollment|Saving/ }).closest('form')); });

async function openAndFill(childName = 'Asha Kumar') {
  renderPage();
  await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/batches?status=ACTIVE'), expect.anything()));
  await act(async () => { fireEvent.click(screen.getAllByText(/Enroll New/)[0].closest('button')); });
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

describe('StudentManagement: enrol consent (K-10)', () => {
  it('the consent box starts unticked; unticked: no request is sent and the error shows', async () => {
    await openAndFill('Unticked Kid');
    expect(consentBox().checked).toBe(false);
    await submit();
    expect(posts()).toHaveLength(0);
    expect(screen.getByText(/only after the parent has signed the consent form/)).toBeTruthy();
  });

  it('ticked: the body has dataProcessing true, photoVideo and whatsapp false, and no evidence note', async () => {
    await openAndFill('Ticked Kid');
    fireEvent.click(consentBox());
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(1));
    const body = lastBody();
    expect(body.consent).toEqual({ dataProcessing: true, photoVideo: false, whatsapp: false, whatsappMarketing: false, evidenceNote: null });
    expect(body.enrolment).not.toHaveProperty('ageBandOverrideReason');
  });

  it('never sends dataProcessing true when the box was not ticked (ticked then unticked)', async () => {
    await openAndFill('Changed Mind Kid');
    fireEvent.click(consentBox());
    fireEvent.click(consentBox());
    await submit();
    expect(posts().filter(([, init]) => JSON.parse(init.body).consent?.dataProcessing === true)).toHaveLength(0);
  });

  it('a double click sends one request', async () => {
    let release;
    postAnswer = () => new Promise((resolve) => { release = () => resolve(json(201, { id: 'x', code: 'LS-2026-0002' })); });
    await openAndFill('Double Click Kid');
    fireEvent.click(consentBox());
    await submit();
    await submit();
    expect(posts()).toHaveLength(1);
    await act(async () => { release(); });
  });
});

describe('StudentManagement: WhatsApp consent', () => {
  it('both boxes start unticked, and only the ticked one is sent', async () => {
    await openAndFill();
    const updates = screen.getByLabelText(/agrees to WhatsApp updates/);
    const offers = screen.getByLabelText(/agrees to WhatsApp offers/);
    expect([updates.checked, offers.checked]).toEqual([false, false]);
    fireEvent.click(consentBox());
    fireEvent.click(updates);
    await submit();
    expect(lastBody().consent).toMatchObject({ whatsapp: true, whatsappMarketing: false });
  });
});

describe('useKidsApi.addStudent: consent comes only from the form', () => {
  it('sends dataProcessing false when the box is not ticked (the server then refuses with CONSENT_REQUIRED)', async () => {
    postAnswer = () => json(422, { status: 422, code: 'CONSENT_REQUIRED', detail: 'The parent must sign the consent form.' });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useKidsApi(), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
    let answer;
    await act(async () => {
      answer = await result.current.addStudent({ name: 'Hook Kid', dob: '2019-05-10', gender: 'Male', parentName: 'Meera', parentPhone: '+91 98400 12345', batchId: BATCH.id, startDate: '2026-12-15', consentSigned: false });
    });
    expect(lastBody().consent.dataProcessing).toBe(false);
    expect(answer.kid).toBeUndefined();
    expect(toast).toHaveBeenCalledWith('The parent must sign the consent form.', 'error');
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
    fireEvent.click(consentBox());
    await submit();
    expect(await screen.findByText(/Age 50 months; band 60–120 months/)).toBeTruthy();
    fireEvent.change(field('Reason for enrolling outside the age band *'), { target: { value: 'Sibling already in this batch' } });
    await submit();
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(lastBody().enrolment.ageBandOverrideReason).toBe('Sibling already in this batch');
    expect(lastBody().consent.dataProcessing).toBe(true);
    const [first, second] = posts().map(([, init]) => init.headers['Idempotency-Key']);
    expect(first).toBeTruthy();
    expect(second).not.toBe(first);
  });

  it('a reason shorter than 3 characters: the server message shows again', async () => {
    postAnswer = () => outside();
    await openAndFill('Short Reason Kid');
    fireEvent.click(consentBox());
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
  });
});
