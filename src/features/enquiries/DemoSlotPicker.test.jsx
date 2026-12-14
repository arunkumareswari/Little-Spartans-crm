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

  it('offers each class date once, and the times of the chosen date only', async () => {
    listDemoOpenings.mockResolvedValue([
      slot('2026-12-15', '17:00', '18:00', 8),
      slot('2026-12-15', '18:30', '19:30', 3, 'Graspers Evening'),
      slot('2026-12-17', '17:00', '18:00', 1),
    ]);
    const { onChange, rerender } = setup();
    await waitFor(() => expect(screen.getAllByRole('combobox')).toHaveLength(2));
    const [dateSelect, timeSelect] = screen.getAllByRole('combobox');
    expect(Array.from(dateSelect.options).filter((o) => o.value).map((o) => o.value)).toEqual(['2026-12-15', '2026-12-17']);
    expect(timeSelect.disabled).toBe(true);

    fireEvent.change(dateSelect, { target: { value: '2026-12-15' } });
    expect(onChange).toHaveBeenLastCalledWith({ demoDate: '2026-12-15', demoTime: '' }); // two classes that day: they choose

    rerender({ date: '2026-12-15' });
    const times = Array.from(screen.getAllByRole('combobox')[1].options).filter((o) => o.value);
    expect(times.map((o) => o.value)).toEqual(['17:00', '18:30']);
    expect(times[0].textContent).toContain('5:00 PM - 6:00 PM (8 seats left)');

    fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: '18:30' } });
    expect(onChange).toHaveBeenLastCalledWith({ demoDate: '2026-12-15', demoTime: '18:30' });
  });

  it('picks the time itself when the date has a single class', async () => {
    listDemoOpenings.mockResolvedValue([slot('2026-12-17', '17:00', '18:00', 1)]);
    const { onChange } = setup();
    await waitFor(() => expect(screen.getAllByRole('combobox')).toHaveLength(2));
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: '2026-12-17' } });
    expect(onChange).toHaveBeenLastCalledWith({ demoDate: '2026-12-17', demoTime: '17:00' });
  });

  it('says so when there is no class, and lets the admin type a time only where allowed', async () => {
    listDemoOpenings.mockResolvedValue([]);
    const first = setup();
    await waitFor(() => expect(screen.getByText(/No upcoming class for this program at this location yet/)).toBeTruthy());
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
    first.rerender({ allowManual: true });
    await waitFor(() => expect(screen.getByText(/enter a date and time yourself/)).toBeTruthy());
  });
});
