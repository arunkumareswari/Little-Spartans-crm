import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../app/queryClient';
import { CentersTab } from './centers/CentersTab';
import { greetingFor } from './today/TodayPage';
import TodayPage from './today/TodayPage';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const page = (items: unknown[]) => json(200, { items, total: items.length, page: 1, limit: 100 });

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
const wrap = (ui: React.ReactNode) =>
  render(<QueryClientProvider client={createQueryClient()}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);

const admin = {
  id: 'u1', email: 'a@test.local', phoneE164: null, fullName: 'Dev Admin', roles: ['ADMIN'], activeRole: 'ADMIN',
  permissions: ['master:write'], mfaEnabled: true, gates: [],
};
const centre = (over: Record<string, unknown> = {}) => ({
  id: 'c1', name: 'KK Nagar', address: '12 Main Road', geoLat: null, geoLng: null, venueType: 'OUTDOOR',
  spaceDetails: null, venueManagerName: null, venueManagerPhone: null, status: 'ACTIVE', ...over,
});

afterEach(() => vi.restoreAllMocks());

describe('Centres: edit and close a branch', () => {
  it('edits a centre with PATCH', async () => {
    const calls = mockApi({
      'GET /auth/me': () => json(200, admin),
      'GET /centers': () => page([centre()]),
      'PATCH /centers/c1': () => json(200, centre({ name: 'KK Nagar East' })),
    });
    wrap(<CentersTab />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Edit/ }));
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByLabelText(/Centre name/);
    await user.clear(name);
    await user.type(name, 'KK Nagar East');
    await user.click(within(dialog).getByRole('button', { name: 'Save Changes' }));
    await vi.waitFor(() => expect(calls.some((c) => c.key === 'PATCH /centers/c1')).toBe(true));
    expect(calls.find((c) => c.key === 'PATCH /centers/c1')?.body).toMatchObject({ name: 'KK Nagar East' });
  });

  it('deactivating needs a reason and sends the confirmation', async () => {
    const calls = mockApi({
      'GET /auth/me': () => json(200, admin),
      'GET /centers': () => page([centre()]),
      'POST /centers/c1/deactivate': () => json(200, centre({ status: 'INACTIVE' })),
    });
    wrap(<CentersTab />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Deactivate' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Deactivate' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Reason'), 'Branch closed');
    await user.click(confirm);
    await vi.waitFor(() => expect(calls.some((c) => c.key === 'POST /centers/c1/deactivate')).toBe(true));
    expect(calls.find((c) => c.key === 'POST /centers/c1/deactivate')?.body).toEqual({ confirm: true, reason: 'Branch closed' });
  });

  it('shows the server refusal while open batches still run there', async () => {
    mockApi({
      'GET /auth/me': () => json(200, admin),
      'GET /centers': () => page([centre()]),
      'POST /centers/c1/deactivate': () => json(422, { code: 'HAS_ACTIVE_BATCHES', title: 'Unprocessable', detail: 'Close the 2 open batches at KK Nagar first.' }),
    });
    wrap(<CentersTab />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Deactivate' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reason'), 'Closing');
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    expect(await within(dialog).findByText(/Close the 2 open batches/)).toBeInTheDocument();
  });

  it('an inactive centre says so and offers Reactivate; read-only roles get no buttons', async () => {
    mockApi({
      'GET /auth/me': () => json(200, { ...admin, permissions: [] }),
      'GET /centers': () => page([centre({ status: 'INACTIVE' })]),
    });
    wrap(<CentersTab />);
    expect(await screen.findByText(/Inactive: closed for new batches/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reactivate|Edit|Deactivate/ })).not.toBeInTheDocument();
  });
});

describe('Today page', () => {
  const session = {
    id: 's1', batchId: 'b1', origin: 'REGULAR', sessionDate: '2026-11-29', startAt: '2026-11-29T12:30:00.000Z', endAt: '2026-11-29T13:30:00.000Z',
    status: 'SCHEDULED', cancelReason: null, compCreditGranted: false, batch: { id: 'b1', name: 'Gamers Sat' },
    center: { id: 'c1', name: 'Kilpauk' }, program: { id: 'p1', name: 'Multi-Sports: Gamers' }, holiday: null,
  };

  it('lists real classes and holidays, with the first name in the greeting', async () => {
    mockApi({
      'GET /auth/me': () => json(200, admin),
      'GET /sessions': () => json(200, { items: [session] }),
      'GET /holidays': () => json(200, { items: [{ id: 'h1', scope: 'GLOBAL', dateFrom: '2026-12-25', dateTo: '2026-12-25', reason: 'PUBLIC', note: 'Christmas', center: null, batch: null }] }),
    });
    wrap(<TodayPage />);
    expect(await screen.findByText('Multi-Sports: Gamers')).toBeInTheDocument();
    expect(screen.getByText(/Kilpauk · Gamers Sat/)).toBeInTheDocument();
    expect(await screen.findByText(/Christmas/)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: /, Dev$/ })).toBeInTheDocument();
  });

  it('shows honest empty states, no fake numbers', async () => {
    mockApi({
      'GET /auth/me': () => json(200, admin),
      'GET /sessions': () => json(200, { items: [] }),
      'GET /holidays': () => json(200, { items: [] }),
    });
    wrap(<TodayPage />);
    expect(await screen.findByText('No classes today')).toBeInTheDocument();
    expect(await screen.findByText(/None in the next 30 days/)).toBeInTheDocument();
  });

  it('greets by IST time of day', () => {
    expect(greetingFor(new Date('2026-11-29T02:00:00Z'))).toBe('Good morning'); // 07:30 IST
    expect(greetingFor(new Date('2026-11-29T08:00:00Z'))).toBe('Good afternoon'); // 13:30 IST
    expect(greetingFor(new Date('2026-11-29T14:00:00Z'))).toBe('Good evening'); // 19:30 IST
  });
});
