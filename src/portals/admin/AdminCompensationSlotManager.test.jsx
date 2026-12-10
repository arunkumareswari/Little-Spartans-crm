// Cancelling a compensation slot needs a typed reason (audit log), not a browser confirm with a fixed text.
// The network is mocked at fetch, so the real services and hook run.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminCompensationSlotManager from './AdminCompensationSlotManager';

const toast = vi.fn();
vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: toast, data: {} }) }));

const CENTER = { id: '11111111-1111-4111-8111-111111111111', name: 'Riverside Arena', status: 'ACTIVE' };
const PROGRAM = { id: '22222222-2222-4222-8222-222222222222', name: 'Multi-Sport', status: 'ACTIVE' };
const SLOT = {
  id: '55555555-5555-4555-8555-555555555555', batchLabel: 'Saturday make-up', date: '2099-01-10', startTime: '08:00', endTime: '09:00', capacity: 10,
  center: { id: CENTER.id, name: CENTER.name }, program: { id: PROGRAM.id, name: PROGRAM.name },
  children: [{ childId: '66666666-6666-4666-8666-666666666666', code: 'LS-2026-0001', name: 'Asha', note: null, missedDate: '2026-11-01' }],
};

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
let cancelAnswer;
const posts = () => fetch.mock.calls.filter(([, init]) => init?.method === 'POST');

async function openCancel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><AdminCompensationSlotManager /></QueryClientProvider>);
  await screen.findAllByText(/Saturday make-up/);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  return screen.getByRole('dialog', { name: 'Cancel compensation slot' });
}
const confirm = (dialog) => act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel slot' })); });
const type = (dialog, text) => fireEvent.change(within(dialog).getByPlaceholderText('Reason (saved in the audit log)'), { target: { value: text } });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
beforeEach(() => {
  toast.mockClear();
  cancelAnswer = () => json(200, { released: 1 });
  vi.stubGlobal('confirm', vi.fn(() => true));
  vi.stubGlobal('fetch', vi.fn((url, init = {}) => {
    if (init.method === 'POST') return cancelAnswer();
    const u = String(url);
    if (u.includes('/compensation-slots')) return json(200, { items: [SLOT] });
    if (u.includes('/centers')) return json(200, { items: [CENTER], total: 1, page: 1, limit: 100 });
    if (u.includes('/programs')) return json(200, { items: [PROGRAM], total: 1, page: 1, limit: 100 });
    return json(200, { items: [], total: 0, page: 1, limit: 100 });
  }));
});

describe('AdminCompensationSlotManager: cancel a slot', () => {
  it('sends the typed reason with confirm: true and never uses window.confirm', async () => {
    const dialog = await openCancel();
    expect(dialog.textContent).toContain('1 kid(s) get their credit back.');
    type(dialog, '  Ground is closed  ');
    await confirm(dialog);
    expect(posts()).toHaveLength(1);
    expect(posts()[0][0]).toContain(`/compensation-slots/${SLOT.id}/cancel`);
    expect(JSON.parse(posts()[0][1].body)).toEqual({ confirm: true, reason: 'Ground is closed' });
    expect(window.confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sends nothing without a reason of at least 3 characters', async () => {
    const dialog = await openCancel();
    type(dialog, 'no');
    await confirm(dialog);
    expect(posts()).toHaveLength(0);
    expect(dialog.textContent).toContain('Please give a reason');
  });

  it('keeps the dialog open with the server message when the cancel is refused', async () => {
    cancelAnswer = () => json(409, { title: 'This slot was already cancelled.', detail: 'This slot was already cancelled.', code: 'SLOT_CANCELLED', status: 409 });
    const dialog = await openCancel();
    type(dialog, 'Ground is closed');
    await confirm(dialog);
    expect(screen.getByRole('dialog').textContent).toContain('This slot was already cancelled.');
  });

  it('"Keep slot" closes without sending', async () => {
    const dialog = await openCancel();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep slot' }));
    expect(posts()).toHaveLength(0);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
