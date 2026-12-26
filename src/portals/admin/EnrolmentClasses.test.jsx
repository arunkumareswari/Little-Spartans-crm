// The classes of a plan: a short list, all of them on request, and every class marked on the calendar.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import EnrolmentClasses from './EnrolmentClasses';
import { listEnrolmentClasses } from '../../services/kids';

vi.mock('../../services/kids');
const cls = (date, status, number, over = {}) => ({ date, startTime: '17:00', endTime: '17:50', status, number, sessionId: 's', coaches: [], place: null, ...over });
const open = (props) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><EnrolmentClasses enrolmentId="e1" title="Gamers" {...props} /></QueryClientProvider>);
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('EnrolmentClasses', () => {
  it('shows the next classes, then all, and marks each on the calendar', async () => {
    listEnrolmentClasses.mockResolvedValue([
      cls('2020-01-06', 'PRESENT', 1), cls('2020-01-10', 'ABSENT', 2),
      cls('2099-01-02', 'HOLIDAY', null), cls('2099-01-05', 'SCHEDULED', 3), cls('2099-01-09', 'SCHEDULED', 4), cls('2099-02-02', 'COMPENSATION', null, { place: 'Movers, Kilpauk' }),
    ]);
    open();
    expect(await screen.findByText('4 classes · 1 present · 1 absent · 1 holiday')).toBeTruthy();
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('January 2099')).toBeTruthy();
    expect(screen.getByLabelText(/5 Jan: Class/).textContent).toBe('5');
    fireEvent.click(screen.getByLabelText('Next month'));
    expect(screen.getByLabelText(/2 Feb: Compensation.*Movers, Kilpauk/)).toBeTruthy();
    expect(screen.getByLabelText('Next month').disabled).toBe(true);
    fireEvent.click(screen.getByText('View all classes'));
    expect(screen.getAllByRole('row')).toHaveLength(6);
  });

  it('a past plan loads only when opened', async () => {
    listEnrolmentClasses.mockResolvedValue([cls('2020-01-06', 'PRESENT', 1)]);
    open({ startOpen: false });
    expect(listEnrolmentClasses).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('View classes'));
    expect(await screen.findByText('January 2020')).toBeTruthy();
  });
});
