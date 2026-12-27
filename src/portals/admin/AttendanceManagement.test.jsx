// Kids Attendance register: the Admin marks in the row; the Super Coach only looks.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AttendanceManagement from './AttendanceManagement';

const today = new Date().toLocaleDateString('en-CA');
const edit = vi.fn(async () => ({ success: true }));
const markAll = vi.fn(async () => ({ success: true }));
const kid = (id, name) => ({ id, uuid: `u-${id}`, name, center: 'KK Nagar', program: 'Gamers', batchId: 'b1', batch: 'Gamers', enrolledClasses: ['b1'], parentName: 'Parent', parentPhone: '+910000000000', status: 'Active', planFrom: '', planTo: '2099-01-01' });
const data = {
  dates: { from: today, to: today },
  students: [kid('K1', 'Nila'), kid('K2', 'Kavin')],
  classes: [{ id: 'b1', name: 'Gamers', program: 'Gamers', center: 'KK Nagar', coach: 'Coach One', status: 'Active', daysOfWeek: [6, 7] }],
  classSchedules: [{ id: 's1', startTime: '10:00', timing: '10:00 AM – 10:50 AM', batchId: 'b1', batch: 'Gamers', date: today, status: 'Scheduled', location: 'KK Nagar', program: 'Gamers' }],
  attendanceRecords: [{ id: 'a2', studentId: 'K2', studentName: 'Kavin', batchId: 'b1', batchName: 'Gamers', program: 'Gamers', location: 'KK Nagar', date: today, sessionId: 's1', status: 'Absent', submittedByName: 'Coach One' }],
  locations: [{ id: 'c1', name: 'KK Nagar' }], programs: [], parents: [], userAccounts: [],
};
vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: vi.fn() }) }));
vi.mock('../../features/attendance/useAttendanceApi', () => ({ useAttendanceApi: () => ({ data, loadError: null, editSingleStudentAttendanceRecord: edit, markAllPresent: markAll }) }));

beforeEach(() => { edit.mockClear(); markAll.mockClear(); });
afterEach(cleanup);

describe('AttendanceManagement', () => {
  it('saves the first mark at once, from the menu under Not Marked', async () => {
    render(<AttendanceManagement />);
    fireEvent.click(screen.getByRole('button', { name: 'Not Marked: Nila' }));
    fireEvent.click(screen.getByRole('button', { name: 'Present' }));
    await waitFor(() => expect(edit).toHaveBeenCalledWith({ studentId: 'K1', batchId: 'b1', date: today, newStatus: 'Present' }));
    expect(screen.queryByText('Change Attendance')).toBeNull();
  });

  it('asks for a reason before changing a mark', () => {
    render(<AttendanceManagement />);
    fireEvent.click(screen.getByRole('button', { name: 'Absent: Kavin' }));
    expect(edit).not.toHaveBeenCalled();
    expect(screen.getByText('Change Attendance')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Why is it changed/), { target: { value: 'Came late' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(edit).toHaveBeenCalledWith(expect.objectContaining({ studentId: 'K2', newStatus: 'Present', reason: 'Came late', sessionId: 's1' }));
  });

  it('marks the rest of one batch Present, leaving the kids already marked', async () => {
    render(<AttendanceManagement />);
    expect(screen.queryByRole('button', { name: /Remaining Present/ })).toBeNull(); // no batch chosen yet
    fireEvent.change(screen.getByLabelText('Batch'), { target: { value: 'b1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark Remaining Present (1)' }));
    expect(markAll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Mark Present' }));
    await waitFor(() => expect(markAll).toHaveBeenCalledWith({ studentIds: ['K1'], batchId: 'b1', date: today }));
  });

  it('shows the class days and time, and opens the kid from the name', () => {
    render(<AttendanceManagement />);
    expect(screen.getAllByText('Sat/Sun')).toHaveLength(2);
    expect(screen.getAllByText('10:00 AM – 10:50 AM')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Nila' }));
    expect(window.location.search).toContain('kid=K1');
    window.history.replaceState({}, '', '/');
  });

  it('gives the Super Coach no way to mark or edit, and shows no approval', () => {
    render(<AttendanceManagement portalRole="super_coach" />);
    expect(screen.queryByRole('button', { name: /: Nila$/ })).toBeNull();
    fireEvent.change(screen.getByLabelText('Batch'), { target: { value: 'b1' } });
    expect(screen.queryByRole('button', { name: /^Mark .*Present/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nila' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Kavin' }));
    expect(screen.getByText('View Details')).toBeTruthy();
    expect(screen.queryByText('Change Attendance')).toBeNull();
    expect(screen.queryByRole('button', { name: /: Kavin$/ })).toBeNull();
    expect(screen.queryByText(/approv/i)).toBeNull();
  });
});
