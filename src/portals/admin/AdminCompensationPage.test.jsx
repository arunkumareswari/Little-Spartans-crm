// Waiting Kids -> Book -> Booked -> Reallocate / Cancel, with the services mocked.
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminCompensationPage from './AdminCompensationPage';
import { bookMakeup, cancelBooking, eligibleSessions, listBookings, listCredits, moveBooking } from '../../services/compensation';

configure({ asyncUtilTimeout: 10_000 }); // the first render is slow when the whole suite runs
const toast = vi.fn();
vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: toast }) }));
vi.mock('../../services/compensation');

const child = { id: 'k1', code: 'LS-KID-26001', name: 'Asha' };
const missed = { sessionId: 's0', sessionDate: '2098-12-29', batchName: 'Gamers Mon/Fri' };
const session = (id, over = {}) => ({
  id, sessionId: id, status: 'SCHEDULED', sessionDate: '2099-01-10', startAt: '2099-01-10T11:30:00Z', endAt: '2099-01-10T12:20:00Z',
  batch: { id: 'b1', name: 'Teamers Mon/Wed' }, center: { id: 'c1', name: 'Kilpauk' }, program: { id: 'p1', name: 'Teamers' }, seatsLeft: 3, coaches: ['Hanif'], ...over,
});
const booking = (id, status, over) => ({ id, status, child, missed, session: session(`s-${id}`, over) });
const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AdminCompensationPage /></QueryClientProvider>);
const dialogOf = async (title) => (await screen.findByRole('heading', { name: title })).closest('.fixed') || document.body;

beforeEach(() => {
  listCredits.mockResolvedValue([{ id: 'cr1', spendable: true, expiresOn: '2099-03-01', child, missed }]);
  listBookings.mockResolvedValue([]);
  eligibleSessions.mockResolvedValue({ balance: 1, sessions: [session('s1'), session('s2', { center: { id: 'c2', name: 'Anna Nagar' } })] });
  for (const f of [bookMakeup, moveBooking, cancelBooking]) f.mockResolvedValue({ id: 'x' });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('AdminCompensationPage', () => {
  it('books the picked class for that missed class', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Book' }));
    const dialog = await dialogOf('Book compensation class');
    const confirm = within(dialog).getByRole('button', { name: 'Book this class' });
    await within(dialog).findAllByRole('radio');
    expect(confirm.disabled).toBe(true);
    fireEvent.click(within(dialog).getAllByRole('radio')[1]);
    fireEvent.click(confirm);
    await waitFor(() => expect(bookMakeup).toHaveBeenCalledWith('k1', 's2', 'cr1', false));
    expect(await screen.findByText('No compensation classes booked yet.')).toBeTruthy(); // moved to the Booked tab
  });

  it('says so when the class is a regular one of the renewed plan, and moves that on booking', async () => {
    eligibleSessions.mockResolvedValue({ balance: 1, sessions: [session('s1', { renewedClass: true }), session('s2')] });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Book' }));
    const radios = await screen.findAllByRole('radio');
    fireEvent.click(radios[1]);
    expect(screen.queryByText(/has renewed the plan/)).toBeNull();
    fireEvent.click(radios[0]);
    expect(screen.getByText(/Asha has renewed the plan, and .+ is its first regular class/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Move regular class and book' }));
    await waitFor(() => expect(bookMakeup).toHaveBeenCalledWith('k1', 's1', 'cr1', true));
  });

  it('lists bookings with their status; only one that can still change has actions', async () => {
    listBookings.mockResolvedValue([booking('b1', 'CONFIRMED'), booking('b2', 'ATTENDED'), booking('b3', 'CANCELLED'), booking('b4', 'CONFIRMED', { startAt: '2020-01-10T11:30:00Z' }), booking('b5', 'CONFIRMED', { status: 'CANCELLED' })]);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Booked (4)' }));
    for (const label of ['Booked', 'Attended', 'Not marked', 'Class cancelled']) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Reallocate' })).toHaveLength(2);

    fireEvent.click(screen.getAllByRole('button', { name: 'Reallocate' })[0]);
    const move = await dialogOf('Reallocate compensation class');
    fireEvent.click((await within(move).findAllByRole('radio'))[0]);
    fireEvent.click(within(move).getByRole('button', { name: 'Move to this class' }));
    await waitFor(() => expect(moveBooking).toHaveBeenCalledWith('b1', 's1', false));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Reallocate compensation class' })).toBeNull());

    fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);
    const cancel = await dialogOf('Cancel compensation class');
    fireEvent.change(within(cancel).getByLabelText('Reason'), { target: { value: 'Parent cannot come' } });
    fireEvent.click(within(cancel).getByRole('button', { name: 'Cancel class' }));
    await waitFor(() => expect(cancelBooking).toHaveBeenCalledWith('b1', 'Parent cannot come'));
  });

  it('a refused booking stays open and shows the reason', async () => {
    bookMakeup.mockRejectedValue(new Error('That session is full.'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Book' }));
    fireEvent.click((await screen.findAllByRole('radio'))[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Book this class' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('That session is full.', 'error'));
    expect(screen.getByRole('heading', { name: 'Book compensation class' })).toBeTruthy();
  });
});
