// Demo date and time: any day from today on a calendar, and the time from hour, minute and AM/PM columns.
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import DemoSlotPicker, { clockLabel } from './DemoSlotPicker';

function setup(props = {}) {
  const onChange = vi.fn();
  const ui = (p) => <DemoSlotPicker date="" time="" onChange={onChange} {...props} {...p} />;
  const view = render(ui());
  return { onChange, rerender: (p) => view.rerender(ui(p)) };
}

// 18 Dec 2026, 10:00 IST
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-18T04:30:00Z') }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('DemoSlotPicker', () => {
  it('formats clock times', () => {
    expect(clockLabel('17:00')).toBe('5:00 PM');
    expect(clockLabel('09:30')).toBe('9:30 AM');
    expect(clockLabel('12:00')).toBe('12:00 PM');
  });

  it('lets any day from today be picked, not the days before', () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByRole('button', { name: /Select date/ }));
    const calendar = screen.getByRole('dialog', { name: 'Pick a demo date' });
    const day = (n) => Array.from(calendar.querySelectorAll('button')).find((b) => b.textContent === String(n));
    expect(day(17).disabled).toBe(true);
    expect(day(18).disabled).toBe(false);
    expect(day(23).disabled).toBe(false);
    fireEvent.click(day(23));
    expect(onChange).toHaveBeenLastCalledWith({ demoDate: '2026-12-23', demoTime: '' });
    expect(screen.queryByRole('dialog', { name: 'Pick a demo date' })).toBeNull();
  });

  it('builds the time from hour, minute and AM/PM', () => {
    const { onChange, rerender } = setup({ date: '2026-12-23' });
    fireEvent.click(screen.getByRole('button', { name: /Select time/ }));
    const box = () => within(screen.getByRole('dialog', { name: 'Pick a demo time' }));
    fireEvent.click(box().getByRole('button', { name: '6' }));
    expect(onChange).toHaveBeenLastCalledWith({ demoDate: '2026-12-23', demoTime: '18:00' }); // PM by default
    rerender({ date: '2026-12-23', time: '18:00' });
    fireEvent.click(box().getByRole('button', { name: '30' }));
    expect(onChange).toHaveBeenLastCalledWith({ demoDate: '2026-12-23', demoTime: '18:30' });
    rerender({ date: '2026-12-23', time: '18:30' });
    fireEvent.click(box().getByRole('button', { name: 'AM' }));
    expect(onChange).toHaveBeenLastCalledWith({ demoDate: '2026-12-23', demoTime: '06:30' });
    fireEvent.click(box().getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog', { name: 'Pick a demo time' })).toBeNull();
  });

  it('with classes, only their days open and only their times are listed', () => {
    const cls = (date, startTime, batchName) => ({ date, startTime, endTime: '18:40', batchName });
    const classes = [cls('2026-12-21', '17:00', 'A'), cls('2026-12-21', '17:50', 'B'), cls('2026-12-25', '17:00', 'A')];
    const { onChange, rerender } = setup({ classes });
    expect(screen.getByRole('button', { name: /Select time/ }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Select date/ }));
    const day = (n) => Array.from(screen.getByRole('dialog').querySelectorAll('button')).find((b) => b.textContent === String(n));
    expect(day(22).disabled).toBe(true);
    fireEvent.click(day(21));
    expect(onChange).toHaveBeenLastCalledWith({ demoDate: '2026-12-21', demoTime: '' }); // two classes: staff pick
    rerender({ classes, date: '2026-12-21' });
    fireEvent.click(screen.getByRole('button', { name: /Select time/ }));
    const times = within(screen.getByRole('dialog', { name: 'Pick a demo time' })).getAllByRole('button');
    expect(times).toHaveLength(2);
    fireEvent.click(times[1]);
    expect(onChange).toHaveBeenLastCalledWith({ demoDate: '2026-12-21', demoTime: '17:50' });
  });

  it('warns when the time chosen today has already passed', () => {
    setup({ date: '2026-12-18', time: '09:00' });
    expect(screen.getByText(/This time has passed today/)).toBeTruthy();
    cleanup();
    setup({ date: '2026-12-18', time: '17:00' });
    expect(screen.queryByText(/This time has passed today/)).toBeNull();
  });
});
