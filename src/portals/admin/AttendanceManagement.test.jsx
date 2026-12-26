// Kids Attendance register: the Admin marks in the row; the Super Coach only looks.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AttendanceManagement from './AttendanceManagement';

const today = new Date().toLocaleDateString('en-CA');
const edit = vi.fn(async () => ({ success: true }));
const kid = (id, name) => ({ id, uuid: `u-${id}`, name, center: 'KK Nagar', program: 'Gamers', batchId: 'b1', batch: 'Gamers', enrolledClasses: ['b1'], parentName: 'Parent', parentPhone: '+910000000000', status: 'Active', planFrom: '', planTo: '2099-01-01' });
const data = {
  dates: { from: today, to: today },
  students: [kid('K1', 'Nila'), kid('K2', 'Kavin')],
  classes: [{ id: 'b1', name: 'Gamers', program: 'Gamers', center: 'KK Nagar', coach: 'Coach One', status: 'Active' }],
  classSchedules: [{ id: 's1', batchId: 'b1', batch: 'Gamers', date: today, status: 'Scheduled', location: 'KK Nagar', program: 'Gamers' }],
  attendanceRecords: [{ id: 'a2', studentId: 'K2', studentName: 'Kavin', batchId: 'b1', batchName: 'Gamers', program: 'Gamers', location: 'KK Nagar', date: today, sessionId: 's1', status: 'Absent', submittedByName: 'Coach One' }],
  locations: [{ id: 'c1', name: 'KK Nagar' }], programs: [], parents: [], userAccounts: [],
};
vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: vi.fn() }) }));
vi.mock('../../features/attendance/useAttendanceApi', () => ({ useAttendanceApi: () => ({ data, loadError: null, editSingleStudentAttendanceRecord: edit }) }));

beforeEach(() => edit.mockClear());
afterEach(cleanup);

describe('AttendanceManagement', () => {
  it('saves the first mark at one click', async () => {
    render(<AttendanceManagement />);
    fireEvent.click(screen.getByRole('button', { name: 'Present: Nila' }));
    await waitFor(() => expect(edit).toHaveBeenCalledWith({ studentId: 'K1', batchId: 'b1', date: today, newStatus: 'Present' }));
    expect(screen.queryByText('Edit Kid Attendance')).toBeNull();
  });

  it('asks for a reason before changing a mark', () => {
    render(<AttendanceManagement />);
    fireEvent.click(screen.getByRole('button', { name: 'Present: Kavin' }));
    expect(edit).not.toHaveBeenCalled();
    expect(screen.getByText('Edit Kid Attendance')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Explain why/), { target: { value: 'Came late' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(edit).toHaveBeenCalledWith(expect.objectContaining({ studentId: 'K2', newStatus: 'Present', reason: 'Came late', sessionId: 's1' }));
  });

  it('gives the Super Coach no way to mark or edit, and shows no approval', () => {
    render(<AttendanceManagement portalRole="super_coach" />);
    expect(screen.queryByRole('button', { name: /: Nila$/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Kavin' }));
    expect(screen.getByText('View Details')).toBeTruthy();
    expect(screen.queryByText('Edit Attendance')).toBeNull();
    expect(screen.queryByText(/approv/i)).toBeNull();
  });
});
