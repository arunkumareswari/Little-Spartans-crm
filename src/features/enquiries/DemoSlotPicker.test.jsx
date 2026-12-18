import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../../services/demos', () => ({ listDemoOpenings: vi.fn() }));
import { listDemoOpenings } from '../../services/demos';
import DemoSlotPicker, { clockLabel } from './DemoSlotPicker';

const slot = (date, startTime, endTime, seatsLeft, batchName = 'Graspers Tue/Thu') => ({ date, startTime, endTime, batchId: 'b1', batchName, seatsLeft });

function setup(props = {}) {
  const onChange = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (p) => (
    <QueryClientProvider client={client}>
      <DemoSlotPicker centerId="c1" programId="p1" date="" time="" onChange={onChange} {...props} {...p} />
    </QueryClientProvider>
  );
  const view = render(ui());
  return { onChange, rerender: (p) => view.rerender(ui(p)) };
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('DemoSlotPicker', () => {
  it('formats clock times', () => {
    expect(clockLabel('17:00')).toBe('5:00 PM');
    expect(clockLabel('09:30')).toBe('9:30 AM');
    expect(clockLabel('12:00')).toBe('12:00 PM');
  });

  it('asks for a location and program first, without calling the API', () => {
    setup({ centerId: '', programId: '' });
    expect(screen.getByText(/Pick an academy location and a sports program/)).toBeTruthy();
    expect(listDemoOpenings).not.toHaveBeenCalled();
  });

  it('opens a calendar where only class days can be picked, then shows that day\'s times to click', async () => {
    listDemoOpenings.mockResolvedValue([
      slot('2026-12-15', '17:00', '18:00', 8),
      slot('2026-12-15', '18:30', '19:30', 3, 'Graspers Evening'),
      slot('2026-12-17', '17:00', '18:00', 1),
    ]);
    const { onChange, rerender } = setup();
    const field = await screen.findByRole('button', { name: /Select date/ });
    expect(screen.getByText('Pick a date first')).toBeTruthy();

    fireEvent.click(field);
    const calendar = screen.getByRole('dialog', { name: 'Pick a demo date' });
    const day = (n) => Array.from(calendar.querySelectorAll('button')).find((b) => b.textContent === String(n));
    expect(day(15).disabled).toBe(false);
    expect(day(17).disabled).toBe(false);
    expect(day(16).disabled).toBe(true);

    fireEvent.click(day(15));
    expect(onChange).toHaveBeenLastCalledWith({ demoDate: '2026-12-15', demoTime: '' }); // two classes that day: they choose
    expect(screen.queryByRole('dialog', { name: 'Pick a demo date' })).toBeNull();

    rerender({ date: '2026-12-15' });
    const times = screen.getAllByRole('radio');
    expect(times).toHaveLength(2);
    expect(times[0].textContent).toContain('5:00 PM - 6:00 PM');
    expect(times[0].textContent).toContain('8 seats left');
    fireEvent.click(times[1]);
    expect(onChange).toHaveBeenLastCalledWith({ demoDate: '2026-12-15', demoTime: '18:30' });

    rerender({ date: '2026-12-15', time: '18:30' });
    expect(screen.getAllByRole('radio')[1].getAttribute('aria-checked')).toBe('true');
  });

  it('picks the time itself when the date has a single class', async () => {
    listDemoOpenings.mockResolvedValue([slot('2026-12-17', '17:00', '18:00', 1)]);
    const { onChange } = setup();
    fireEvent.click(await screen.findByRole('button', { name: /Select date/ }));
    const calendar = screen.getByRole('dialog', { name: 'Pick a demo date' });
    fireEvent.click(Array.from(calendar.querySelectorAll('button')).find((b) => b.textContent === '17'));
    expect(onChange).toHaveBeenLastCalledWith({ demoDate: '2026-12-17', demoTime: '17:00' });
  });

  it('says so when there is no class, and lets the admin type a time only where allowed', async () => {
    listDemoOpenings.mockResolvedValue([]);
    const first = setup();
    await waitFor(() => expect(screen.getByText(/No upcoming class for this program at this location yet/)).toBeTruthy());
    expect(screen.queryByRole('button', { name: /Select date/ })).toBeNull();
    first.rerender({ allowManual: true });
    await waitFor(() => expect(screen.getByText(/enter a date and time yourself/)).toBeTruthy());
  });
});
