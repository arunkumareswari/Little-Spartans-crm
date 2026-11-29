import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../app/queryClient';
import { BatchFormDialog } from './batches/BatchFormDialog';
import { DayChips } from './batches/DayChips';
import { DeclareHolidayDialog } from './holidays/DeclareHolidayDialog';
import { SessionDialog } from './sessions/SessionDialog';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Records every request as "METHOD /path" + parsed body, and answers from the given handlers. */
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
const page = (items: unknown[]) => json(200, { items, total: items.length, page: 1, limit: 100 });
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={createQueryClient()}>{ui}</QueryClientProvider>);

const centres = [
  { id: 'c1', name: 'KK Nagar', status: 'ACTIVE' },
  { id: 'c2', name: 'Kilpauk', status: 'ACTIVE' },
];

afterEach(() => vi.restoreAllMocks());

describe('DayChips', () => {
  function Harness({ onChange }: { onChange: (days: number[]) => void }) {
    const [days, setDays] = useState<number[]>([]);
    return <DayChips value={days} onChange={(d) => { setDays(d); onChange(d); }} />;
  }

  it('toggles days, keeps them sorted and exposes the state to assistive tech', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Thu' }));
    await user.click(screen.getByRole('button', { name: 'Tue' }));
    expect(onChange).toHaveBeenLastCalledWith([2, 4]);
    expect(screen.getByRole('button', { name: /Tue/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Mon' })).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByRole('button', { name: /Tue/ }));
    expect(onChange).toHaveBeenLastCalledWith([4]);
  });
});

describe('DeclareHolidayDialog', () => {
  it('step 1 only previews (dry run); nothing is declared until the admin confirms', async () => {
    const calls = mockApi({
      'GET /centers': () => page(centres),
      'GET /batches': () => page([]),
      'POST /holidays': (body) =>
        body?.dryRun
          ? json(200, { dryRun: true, affectedSessions: 2, byCenter: [{ centerId: 'c2', centerName: 'Kilpauk', count: 1 }, { centerId: 'c1', centerName: 'KK Nagar', count: 1 }] })
          : json(201, { dryRun: false, affectedSessions: 2, holiday: { id: 'h1' } }),
    });
    const onClose = vi.fn();
    wrap(<DeclareHolidayDialog open onClose={onClose} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Note (optional)'), 'Pongal');
    await user.click(screen.getByRole('button', { name: 'Check Impact' }));

    expect(await screen.findByText(/2 sessions at 2 centres will be marked as holiday/)).toBeInTheDocument();
    expect(screen.getByText('Kilpauk: 1')).toBeInTheDocument();
    const posts = () => calls.filter((c) => c.key === 'POST /holidays');
    expect(posts()).toHaveLength(1);
    expect(posts()[0]!.body).toMatchObject({ scope: 'GLOBAL', reason: 'PUBLIC', note: 'Pongal', dryRun: true });
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Declare Holiday' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(posts()).toHaveLength(2);
    expect(posts()[1]!.body).not.toHaveProperty('dryRun');
  });

  it('a centre holiday needs a centre before the impact can be checked, and Back returns to the form', async () => {
    mockApi({
      'GET /centers': () => page(centres),
      'GET /batches': () => page([]),
      'POST /holidays': () => json(200, { dryRun: true, affectedSessions: 0, byCenter: [] }),
    });
    wrap(<DeclareHolidayDialog open onClose={() => undefined} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: 'One centre' }));
    expect(screen.getByRole('button', { name: 'Check Impact' })).toBeDisabled();
    await user.selectOptions(await screen.findByLabelText('Centre'), 'c1');
    await user.click(screen.getByRole('button', { name: 'Check Impact' }));
    expect(await screen.findByText(/No existing sessions are affected/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Check Impact' })).toBeInTheDocument();
  });
});

describe('SessionDialog', () => {
  const session = {
    id: 's1', batchId: 'b1', origin: 'REGULAR', sessionDate: '2026-12-08', startAt: '2026-12-08T10:30:00.000Z', endAt: '2026-12-08T11:30:00.000Z', status: 'SCHEDULED',
    cancelReason: null, compCreditGranted: false, batch: { id: 'b1', name: 'Movers Tue/Thu' }, center: { id: 'c1', name: 'KK Nagar' }, program: { id: 'p1', name: 'Movers' },
    holiday: null, rescheduledTo: null, rescheduledFrom: null,
  };

  it('cancelling sends the reason and the comp-credit choice, then closes', async () => {
    const calls = mockApi({
      'GET /sessions/s1': () => json(200, session),
      'POST /sessions/s1/cancel': () => json(200, { ...session, status: 'CANCELLED' }),
    });
    const onClose = vi.fn();
    wrap(<SessionDialog sessionId="s1" canChange onClose={onClose} />);
    const user = userEvent.setup();

    expect(await screen.findByText('Tuesday, 8 December 2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel Session' }));
    const submit = screen.getByRole('button', { name: 'Cancel Session' });
    expect(submit).toBeDisabled(); // a reason is required
    await user.type(screen.getByLabelText('Reason'), 'Heavy rain');
    await user.click(screen.getByRole('checkbox', { name: /compensation credit/i }));
    await user.click(submit);

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.find((c) => c.key === 'POST /sessions/s1/cancel')!.body).toEqual({ confirm: true, reason: 'Heavy rain', grantCompCredit: true });
  });

  it('shows server rules in plain language when a reschedule is refused', async () => {
    mockApi({
      'GET /sessions/s1': () => json(200, session),
      'POST /sessions/s1/reschedule': () => json(422, { code: 'TARGET_IS_HOLIDAY', detail: 'That date is a holiday. Choose another date.' }),
    });
    wrap(<SessionDialog sessionId="s1" canChange onClose={() => undefined} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Reschedule' }));
    await user.type(screen.getByLabelText('Starts'), '10:00');
    await user.type(screen.getByLabelText('Reason'), 'Coach away');
    await user.click(screen.getByRole('button', { name: 'Move Session' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That date is a holiday. Choose another date.');
  });

  it('read-only roles see the details but no action buttons', async () => {
    mockApi({ 'GET /sessions/s1': () => json(200, session) });
    wrap(<SessionDialog sessionId="s1" canChange={false} onClose={() => undefined} />);
    expect(await screen.findByText('Tuesday, 8 December 2026')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel Session' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reschedule' })).not.toBeInTheDocument();
  });

  it('explains how a cancelled session was handled', async () => {
    mockApi({ 'GET /sessions/s1': () => json(200, { ...session, status: 'CANCELLED', cancelReason: 'Heavy rain', compCreditGranted: true }) });
    wrap(<SessionDialog sessionId="s1" canChange onClose={() => undefined} />);
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/Reason: Heavy rain\./)).toHaveTextContent('Enrolled kids get a compensation credit.');
  });
});

describe('BatchFormDialog', () => {
  it('creates a batch with sorted days and reports how many sessions were generated', async () => {
    const calls = mockApi({
      'GET /centers': () => page(centres),
      'GET /programs': () => page([{ id: 'p1', name: 'Multi-Sports Movers', family: 'MULTI_SPORTS', minAgeMonths: 30, maxAgeMonths: 42, defaultSessionsTotal: 24, termWeeks: 12, descriptionMd: null, status: 'ACTIVE' }]),
      'POST /batches': () => json(201, { generatedSessions: 17, batch: { id: 'b1' } }),
    });
    wrap(<BatchFormDialog open batch={null} onClose={() => undefined} />);
    const user = userEvent.setup();

    await screen.findByRole('option', { name: /Multi-Sports Movers \(2.5–3.5 yrs\)/ });
    const create = screen.getByRole('button', { name: 'Create Batch' });
    expect(create).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('Program'), 'p1');
    await user.selectOptions(screen.getByLabelText('Centre'), 'c1');
    await user.click(screen.getByRole('button', { name: 'Thu' }));
    await user.click(screen.getByRole('button', { name: 'Tue' }));
    expect(screen.getByPlaceholderText('Multi-Sports Movers · Tue/Thu 16:00')).toBeInTheDocument(); // name preview matches the server's default
    await user.click(create);

    expect(await screen.findByText('17 sessions were created for the next 8 weeks.')).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'POST /batches')!.body).toMatchObject({
      programId: 'p1', centerId: 'c1', daysOfWeek: [2, 4], startTime: '16:00', endTime: '17:00', capacity: 12, validTo: null,
    });
  });

  it('shows server field errors next to the field', async () => {
    mockApi({
      'GET /centers': () => page(centres),
      'GET /programs': () => page([{ id: 'p1', name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 30, maxAgeMonths: 42, defaultSessionsTotal: 24, termWeeks: 12, descriptionMd: null, status: 'ACTIVE' }]),
      'POST /batches': () => json(400, { code: 'VALIDATION_ERROR', detail: 'Please fix the highlighted fields', errors: [{ path: 'endTime', message: 'The end time must be after the start time' }] }),
    });
    wrap(<BatchFormDialog open batch={null} onClose={() => undefined} />);
    const user = userEvent.setup();
    await screen.findByRole('option', { name: /Movers/ });
    await user.selectOptions(screen.getByLabelText('Program'), 'p1');
    await user.selectOptions(screen.getByLabelText('Centre'), 'c1');
    await user.click(screen.getByRole('button', { name: 'Mon' }));
    await user.click(screen.getByRole('button', { name: 'Create Batch' }));
    expect(await screen.findByText('The end time must be after the start time')).toBeInTheDocument();
  });

  it('editing without touching the name does not send it, so an automatic name can follow the new schedule', async () => {
    const batch = {
      id: 'b1', programId: 'p1', centerId: 'c1', name: 'Multi-Sports Movers · Tue/Thu 16:00', daysOfWeek: [2, 4], startTime: '16:00', endTime: '17:00', capacity: 12,
      validFrom: '2026-12-01', validTo: null, status: 'ACTIVE', center: { id: 'c1', name: 'KK Nagar' }, program: { id: 'p1', name: 'Multi-Sports Movers', minAgeMonths: 30, maxAgeMonths: 42 }, upcomingSessions: 17,
    };
    const calls = mockApi({
      'GET /centers': () => page(centres),
      'GET /programs': () => page([]),
      'PATCH /batches/b1': () => json(200, { batch, addedSessions: 16, removedSessions: 14 }),
    });
    wrap(<BatchFormDialog open batch={batch as never} onClose={() => undefined} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Tue/ }));
    await user.click(screen.getByRole('button', { name: 'Mon' }));
    await user.type(screen.getByLabelText('Reason for the change'), 'New timetable');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Saved. 16 sessions added, 14 removed.')).toBeInTheDocument();
    const body = calls.find((c) => c.key === 'PATCH /batches/b1')!.body!;
    expect(body).toMatchObject({ confirm: true, reason: 'New timetable', daysOfWeek: [1, 4] });
    expect(body).not.toHaveProperty('name');
  });
});
