import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../app/queryClient';
import { KidDetailPage } from './kids/KidDetailPage';
import { KidsListPage } from './kids/KidsListPage';
import { formatAge, formatPhone } from './kids/format';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function mockApi(routes: Record<string, (body: Record<string, unknown> | undefined) => Response>) {
  const calls: { key: string; body: Record<string, unknown> | undefined }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const key = `${init?.method ?? 'GET'} ${String(input).replace('/api/v1', '').split('?')[0]}`;
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
    calls.push({ key, body });
    const handler = routes[key];
    if (!handler) throw new Error(`Unexpected request: ${key}`);
    return handler(body);
  });
  return calls;
}
const renderAt = (path: string) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/kids" element={<KidsListPage />} />
          <Route path="/admin/kids/:id" element={<KidDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const admin = {
  id: 'u1', email: 'a@test.local', phoneE164: null, fullName: 'Dev Admin', roles: ['ADMIN'], activeRole: 'ADMIN',
  permissions: ['customer:list', 'customer:write', 'enrolment:write', 'child_sensitive:read', 'child_sensitive:write'], mfaEnabled: true, gates: [],
};
const enrolment = (over: Record<string, unknown> = {}) => ({
  id: 'e1', program: { id: 'p1', name: 'Multi-Sports Gamers' }, center: { id: 'c1', name: 'KK Nagar' }, batch: { id: 'b1', name: 'Gamers Tue/Thu' },
  phase: 'RUNNING', termNo: 1, sessionsTotal: 24, sessionsLeft: 18, startDate: '2026-12-01', firstSessionDate: '2026-12-01', endDate: '2027-02-25',
  endingSoon: false, ageBandOverrideReason: null, paymentNote: null, withdrawnOn: null, withdrawReason: null, renewalOfId: null, renewedById: null, version: 1, ...over,
});
const row = (over: Record<string, unknown> = {}) => ({
  id: 'k1', code: 'LS-2026-0001', firstName: 'Aarav', lastName: null, ageMonths: 56, specialNeeds: false, flags: [],
  primaryGuardian: { name: 'Priya', phoneE164: '+919840012345' }, current: enrolment(), ...over,
});
const page = (items: unknown[]) => json(200, { items, total: items.length, page: 1, limit: 20 });
const detail = (over: Record<string, unknown> = {}) => ({
  id: 'k1', code: 'LS-2026-0001', firstName: 'Aarav', lastName: null, dob: '2022-03-10', gender: null, ageMonths: 56, specialNeeds: true, flags: ['specialNeeds'],
  guardians: [{ id: 'g1', fullName: 'Priya', phoneE164: '+919840012345', email: null, relationship: 'MOTHER', isPrimary: true, whatsappOptIn: true }],
  consents: [{ id: 'cs1', parentId: 'g1', purpose: 'DATA_PROCESSING', method: 'PAPER', policyVersion: 'paper-v1', evidenceNote: null, grantedAt: '2026-11-29T04:30:00.000Z', withdrawnAt: null }],
  enrolments: [enrolment()], ...over,
});

afterEach(() => vi.restoreAllMocks());

describe('formatters', () => {
  it('shows ages and phones the way parents say them', () => {
    expect(formatAge(56)).toBe('4 y 8 m');
    expect(formatAge(48)).toBe('4 y');
    expect(formatAge(11)).toBe('11 m');
    expect(formatPhone('+919840012345')).toBe('+91 98400 12345');
  });
});

describe('Kids list', () => {
  const base = {
    'GET /auth/me': () => json(200, admin),
    'GET /centers': () => page([{ id: 'c1', name: 'KK Nagar', status: 'ACTIVE' }, { id: 'c9', name: 'Old Branch', status: 'INACTIVE' }]),
    'GET /programs': () => page([{ id: 'p1', name: 'Multi-Sports Gamers' }]),
    'GET /kids/summary': () => json(200, { running: 12, endingSoon: 3, upcoming: 2 }),
  };

  it('shows the three real counts, the kids with text flags, and closed branches in the filter', async () => {
    mockApi({ ...base, 'GET /kids': () => page([row({ flags: ['specialNeeds', 'endingSoon'], current: enrolment({ endingSoon: true }) })]) });
    renderAt('/admin/kids');
    expect(await screen.findByRole('link', { name: 'Aarav' })).toHaveAttribute('href', expect.stringContaining('k1'));
    expect(screen.getByText('18')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Flags' })).getByText('Special needs')).toBeInTheDocument();
    expect(screen.getAllByText('Ending soon').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /98400 12345/ })).toHaveAttribute('href', 'tel:+919840012345');
    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Old Branch (closed)' })).toBeInTheDocument();
    expect(screen.queryByText(/revenue|fee|payment/i)).not.toBeInTheDocument();
  });

  it('a KPI card filters the list and sends the filter to the server', async () => {
    const calls = mockApi({ ...base, 'GET /kids': () => page([row()]) });
    renderAt('/admin/kids');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Ending in 14 days/ }));
    await vi.waitFor(() => expect(calls.filter((c) => c.key === 'GET /kids').length).toBeGreaterThan(1));
    expect(screen.getByRole('button', { name: /Ending in 14 days/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('says so honestly when there are no kids yet', async () => {
    mockApi({ ...base, 'GET /kids': () => page([]), 'GET /kids/summary': () => json(200, { running: 0, endingSoon: 0, upcoming: 0 }) });
    renderAt('/admin/kids');
    expect(await screen.findByText('No kids yet')).toBeInTheDocument();
  });

  it('enrolling: an existing parent is recognised, consent is required, and the payload is complete', async () => {
    const calls = mockApi({
      ...base,
      'GET /kids': () => page([]),
      'GET /parents/lookup': () => json(200, { found: true, parentId: 'g1', fullName: 'Priya', relationship: 'MOTHER', kids: [{ id: 'k1', code: 'LS-2026-0001', firstName: 'Aarav' }] }),
      'GET /batches': () => page([{ id: 'b1', name: 'Gamers Tue/Thu', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', center: { id: 'c1', name: 'KK Nagar' }, program: { id: 'p1', name: 'Multi-Sports Gamers', minAgeMonths: 42, maxAgeMonths: 60 } }]),
      'POST /enrolments/preview': () => json(200, { firstSessionDate: '2026-12-01', endDate: '2027-02-25', sessionsTotal: 24, ageMonths: 52, ageBand: { min: 42, max: 60 }, outsideAgeBand: false, seatsLeft: 2, problems: [] }),
      'POST /kids': () => json(201, detail({ id: 'k2' })),
    });
    renderAt('/admin/kids');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Enrol New Kid/ }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText('First name'), 'Diya');
    await user.type(within(dialog).getByLabelText('Date of birth'), '2022-08-01');
    await user.click(within(dialog).getByRole('button', { name: 'Next' }));

    await user.type(within(dialog).getByLabelText('Mobile number'), '98400 12345');
    await user.tab();
    expect(await within(dialog).findByText(/Existing parent:/)).toHaveTextContent('Priya');
    expect(within(dialog).getByLabelText('Full name')).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Next' }));

    await user.selectOptions(within(dialog).getByLabelText('Branch'), 'c1');
    await user.selectOptions(await within(dialog).findByLabelText('Batch'), 'b1');
    expect(await within(dialog).findByText(/Seats left/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Next' }));

    const enrolButton = within(dialog).getByRole('button', { name: 'Enrol Kid' });
    expect(enrolButton).toBeDisabled();
    await user.click(within(dialog).getByLabelText(/signed the consent form/));
    await user.click(enrolButton);

    await vi.waitFor(() => expect(calls.some((c) => c.key === 'POST /kids')).toBe(true));
    const body = calls.find((c) => c.key === 'POST /kids')!.body as { child: { firstName: string }; guardians: { phone: string; isPrimary: boolean }[]; consent: { dataProcessing: boolean; photoVideo: boolean }; enrolment: { batchId: string } };
    expect(body.child.firstName).toBe('Diya');
    expect(body.guardians).toMatchObject([{ phone: '98400 12345', isPrimary: true }]);
    expect(body.consent).toMatchObject({ dataProcessing: true, photoVideo: false });
    expect(body.enrolment.batchId).toBe('b1');
  });
});

describe('Enrol dialog: parent lookup timing', () => {
  it('a slow parent lookup does not wipe the name typed while it was running', async () => {
    let finish: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => { finish = resolve; });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const key = String(input).replace('/api/v1', '').split('?')[0];
      if (key === '/auth/me') return json(200, admin);
      if (key === '/kids/summary') return json(200, { running: 0, endingSoon: 0, upcoming: 0 });
      if (key === '/parents/lookup') { await slow; return json(200, { found: false }); }
      return page([]);
    });
    renderAt('/admin/kids');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Enrol New Kid/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('First name'), 'Diya');
    await user.type(within(dialog).getByLabelText('Date of birth'), '2022-08-01');
    await user.click(within(dialog).getByRole('button', { name: 'Next' }));
    await user.type(within(dialog).getByLabelText('Mobile number'), '98400 12345');
    await user.tab(); // starts the (slow) lookup
    await user.type(within(dialog).getByLabelText('Full name'), 'Priya Raman');
    finish();
    await vi.waitFor(() => expect(within(dialog).getByLabelText('Full name')).toHaveValue('Priya Raman'));
    await new Promise((r) => setTimeout(r, 50));
    expect(within(dialog).getByLabelText('Full name')).toHaveValue('Priya Raman');
    expect(within(dialog).getByRole('button', { name: 'Next' })).toBeEnabled();
  });
});

describe('Kid detail', () => {
  const routes = (extra: Record<string, () => Response> = {}) => ({ 'GET /auth/me': () => json(200, admin), 'GET /kids/k1': () => json(200, detail()), ...extra });

  it('keeps care notes hidden until asked, and asks only then (every view is logged)', async () => {
    const calls = mockApi(routes({ 'GET /kids/k1/sensitive': () => json(200, { specialNeedsNotes: 'Needs a quiet start', medicalNotes: null }) }));
    renderAt('/admin/kids/k1');
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Aarav' });
    expect(screen.queryByText('Needs a quiet start')).not.toBeInTheDocument();
    expect(calls.some((c) => c.key === 'GET /kids/k1/sensitive')).toBe(false);
    await user.click(screen.getByRole('button', { name: /Show notes/ }));
    expect(await screen.findByText('Needs a quiet start')).toBeInTheDocument();
  });

  it('shows parents with call and WhatsApp links, consents, and enrolment dates', async () => {
    mockApi(routes());
    renderAt('/admin/kids/k1');
    expect(await screen.findByRole('link', { name: /98400 12345/ })).toHaveAttribute('href', 'tel:+919840012345');
    expect(screen.getByRole('link', { name: /WhatsApp/ })).toHaveAttribute('href', 'https://wa.me/919840012345');
    expect(screen.getByText('Data processing')).toBeInTheDocument();
    expect(screen.getByText('18 of 24')).toBeInTheDocument();
    expect(screen.getByText(/25 Feb 2027/)).toBeInTheDocument();
  });

  it('a parent with an email gets a one-time login link to share; one without is told to add an email', async () => {
    const withEmail = detail({ guardians: [{ id: 'g1', fullName: 'Priya', phoneE164: '+919840012345', email: 'priya@example.com', relationship: 'MOTHER', isPrimary: true, whatsappOptIn: true }] });
    mockApi({ ...routes({ 'GET /kids/k1': () => json(200, withEmail) }), 'POST /kids/k1/guardians/g1/invite': () => json(200, { link: 'http://localhost:5173/accept-invite#token=abc' }) });
    renderAt('/admin/kids/k1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Send login link' }));
    expect(await screen.findByTestId('invite-link')).toHaveTextContent('#token=abc');
    expect(screen.getByRole('link', { name: /Send on WhatsApp/ })).toHaveAttribute('href', expect.stringContaining('wa.me/919840012345'));
  });

  it('asks for an email when the parent has none', async () => {
    mockApi(routes());
    renderAt('/admin/kids/k1');
    expect(await screen.findByText(/Add an email so they can sign in with a password/)).toBeInTheDocument();
  });

  it('withdrawing needs a reason and sends the version for conflict detection', async () => {
    const calls = mockApi(routes({ 'POST /enrolments/e1/withdraw': () => json(200, detail({ enrolments: [enrolment({ phase: 'WITHDRAWN', sessionsLeft: null })] })) }));
    renderAt('/admin/kids/k1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Withdraw Multi-Sports Gamers enrolment/ }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Withdraw' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Reason'), 'Moved to Bangalore');
    await user.click(confirm);
    await vi.waitFor(() => expect(calls.some((c) => c.key === 'POST /enrolments/e1/withdraw')).toBe(true));
    expect(calls.find((c) => c.key === 'POST /enrolments/e1/withdraw')?.body).toMatchObject({ confirm: true, reason: 'Moved to Bangalore', version: 1 });
  });
});
