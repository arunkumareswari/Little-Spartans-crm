// Add Holiday: whose classes it touches, the end or a new date for each class, and the message for the parents.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HolidayModal, { holidayMessage } from './HolidayModal';
import { listAllBatches } from '../../services/batches';
import { listSessions } from '../../services/sessions';

vi.mock('../../services/batches');
vi.mock('../../services/sessions');

const KK = { id: 'c1', name: 'KK Nagar' };
const KIL = { id: 'c2', name: 'Kilpauk' };
const session = (id, batch, center, over = {}) => ({ id, status: 'SCHEDULED', sessionDate: '2099-01-26', startAt: '2099-01-26T11:30:00Z', endAt: '2099-01-26T12:20:00Z', batch: { id: `b-${id}`, name: batch }, center, ...over });
const classes = [session('s1', 'Gamers Mon/Fri', KK), session('s2', 'Movers Mon/Wed', KK), session('s3', 'Teamers Mon/Fri', KIL), session('s4', 'Old one', KK, { status: 'CANCELLED' })];
const onSave = vi.fn();
const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><HolidayModal locations={[KK, KIL]} onSave={onSave} onClose={() => {}} /></QueryClientProvider>);
const choose = (name, value) => fireEvent.change(document.querySelector(`select[aria-label="${name}"]`) || screen.getByLabelText(name), { target: { value } });

beforeEach(() => {
  listAllBatches.mockResolvedValue([{ id: 'b-s1', name: 'Gamers Mon/Fri', center: KK }, { id: 'b-s2', name: 'Movers Mon/Wed', center: KK }, { id: 'b-s3', name: 'Teamers Mon/Fri', center: KIL }]);
  listSessions.mockResolvedValue(classes);
  onSave.mockResolvedValue({ success: true });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('HolidayModal', () => {
  it('touches the classes of all locations, one location or one batch', async () => {
    open();
    expect(await screen.findByText('Classes on this day (3)')).toBeTruthy();
    choose('Location', 'c1');
    expect(screen.getByText('Classes on this day (2)')).toBeTruthy();
    choose('Batch', 'b-s2');
    expect(screen.getByText('Classes on this day (1)')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Example: Pongal'), { target: { value: 'Rain' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Holiday' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Rain', centerId: 'c1', batchId: 'b-s2', moves: [] })));
    expect((await screen.findByLabelText('Message for parents')).value).toContain('Movers Mon/Wed, KK Nagar');
  });

  it('asks for the new date of a class that is moved, and keeps the form open when the server refuses', async () => {
    open();
    await screen.findByText('Classes on this day (3)');
    fireEvent.change(screen.getByPlaceholderText('Example: Pongal'), { target: { value: 'Pongal' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'New date' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Save Holiday' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/new date and time/);
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Add at the end' })[0]);
    onSave.mockResolvedValue({ success: false, error: 'That date is a holiday.' });
    fireEvent.click(screen.getByRole('button', { name: 'Save Holiday' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('That date is a holiday.'));
  });

  it('tells the parents the new date, or that the class is added at the end', () => {
    const text = holidayMessage({ name: 'Republic Day', from: '2099-01-26', to: '2099-01-26', classes: classes.slice(0, 2), moves: { s1: { date: '2099-01-30', startTime: '17:00' } } });
    expect(text).toMatch(/Gamers Mon\/Fri, KK Nagar .+: held on .*30 Jan.*5:00 PM/);
    expect(text).toMatch(/Movers Mon\/Wed, KK Nagar .+: added at the end of your plan/);
  });
});
