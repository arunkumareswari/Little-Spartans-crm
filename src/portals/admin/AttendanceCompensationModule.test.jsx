// Admin Attendance Management shell: five live tabs, counts from the API hooks, no CrmContext data.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AttendanceCompensationModule from './AttendanceCompensationModule';

const setActiveSubTab = vi.fn();
let activeSubTab = 'student_attendance';
vi.mock('../../context/CrmContext', () => ({
  useCrm: () => ({ currentView: 'attendance_compensation', activeSubTab, setActiveSubTab }),
}));
vi.mock('../../features/attendance/useWaitingCompensation', () => ({ useWaitingCompensation: () => ({ waiting: [{ id: 'c1' }] }) }));
vi.mock('../../features/attendance/useCoachRegisterApi', () => ({
  useCoachLeaveApi: () => ({ requests: [{ status: 'Pending Admin Final Approval' }, { status: 'Approved' }] }),
}));
vi.mock('../../features/people/useCoachIssuesApi', () => ({ useCoachIssuesApi: () => ({ openCount: 3 }) }));
vi.mock('./AttendanceManagement', () => ({ default: () => <div>register-stub</div> }));
vi.mock('../common/CoachAttendanceCalendar', () => ({ default: () => <div>coach-calendar-stub</div> }));
vi.mock('./AdminLeaveManagementTab', () => ({ default: () => <div>leave-stub</div> }));
vi.mock('./AdminCompensationPage', () => ({ default: () => <div>compensation-stub</div> }));
vi.mock('./AdminFacultyIssuesTab', () => ({ default: () => <div>issues-stub</div> }));

afterEach(() => { cleanup(); activeSubTab = 'student_attendance'; });

describe('AttendanceCompensationModule', () => {
  it('shows the five tabs with counts from the API hooks', () => {
    render(<AttendanceCompensationModule />);
    for (const label of ['Kid Register', 'Coach Attendance', 'Leave Requests (1)', 'Compensation Classes (1)', 'Faculty Issues (3)']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
    expect(screen.getByText('register-stub')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Leave Requests (1)' }));
    expect(setActiveSubTab).toHaveBeenCalledWith('leave_requests');
  });

  it.each([
    ['student_attendance', 'register-stub'], ['coach_attendance', 'coach-calendar-stub'], ['leave_requests', 'leave-stub'],
    ['compensation_management', 'compensation-stub'], ['faculty_issues', 'issues-stub'],
  ])('%s renders its screen', (tab, stub) => {
    activeSubTab = tab;
    render(<AttendanceCompensationModule />);
    expect(screen.getByText(stub)).toBeTruthy();
  });

  it('Compensation Classes has no second tab bar', () => {
    activeSubTab = 'compensation_management';
    render(<AttendanceCompensationModule />);
    expect(screen.queryByRole('button', { name: 'Kid Register' })).toBeNull();
  });

  it('keeps no dead mock comp code', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/portals/admin/AttendanceCompensationModule.jsx'), 'utf8');
    expect(src).not.toMatch(/compensationService|coach_compensation|compensation_history|<Modal/);
    expect(src.match(/const \{([^}]*)\} = useCrm\(\);/)[1]).not.toMatch(/data/);
  });
});
