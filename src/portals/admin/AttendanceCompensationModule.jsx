import React, { useEffect } from 'react';
import { Calendar } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { useCompensationSlotApi } from '../../features/attendance/useCompensationSlotApi';
import { useCoachLeaveApi } from '../../features/attendance/useCoachRegisterApi';
import { useCoachIssuesApi } from '../../features/people/useCoachIssuesApi';
import AttendanceManagement from './AttendanceManagement';
import CoachAttendanceCalendar from '../common/CoachAttendanceCalendar';
import AdminLeaveManagementTab from './AdminLeaveManagementTab';
import AdminCompensationSlotManager from './AdminCompensationSlotManager';
import AdminFacultyIssuesTab from './AdminFacultyIssuesTab';

export default function AttendanceCompensationModule() {
  const { currentView, activeSubTab, setActiveSubTab } = useCrm();

  const coachLeave = useCoachLeaveApi();
  const facultyIssues = useCoachIssuesApi();
  const compensation = useCompensationSlotApi();

  // Resolve active subtab with resilient fallback to student_attendance
  const resolveTab = (tab) => {
    if (tab === 'student_att' || tab === 'student_attendance' || tab === 'attendance') return 'student_attendance';
    if (tab === 'coach_att' || tab === 'coach_attendance') return 'coach_attendance';
    if (tab === 'leave_requests' || tab === 'leaves' || tab === 'coach_leaves' || tab === 'student_leaves') return 'leave_requests';
    if (tab === 'compensation_management' || tab === 'student_compensation' || tab === 'compensation' || tab === 'slots') return 'compensation_management';
    if (tab === 'faculty_issues') return 'faculty_issues';
    if (currentView === 'leaves' || currentView === 'coach_leaves') return 'leave_requests';
    return 'student_attendance';
  };

  const currentTab = resolveTab(activeSubTab);

  useEffect(() => {
    if (activeSubTab !== currentTab && setActiveSubTab) {
      setActiveSubTab(currentTab);
    }
  }, [activeSubTab, currentTab, setActiveSubTab]);

  const pendingLeavesCount = coachLeave.requests.filter(r => r.status === 'Pending Admin Final Approval').length;
  
  const pendingCompCount = compensation.data.compensationRequests.filter(r => r.status === 'Pending Allocation').length;

  return (
    <div className="space-y-6">
      {/* Module Navigation Tabs: five tabs do not fit beside the title below 2xl, so they wrap under it */}
      <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-4 pb-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FFF4E8] text-[#F4510B] border border-[#F4510B20] flex items-center justify-center shrink-0 shadow-2xs">
            <Calendar className="w-5 h-5 text-[#F4510B]" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-[#172B50] tracking-tight">
              Attendance Management
            </h1>
          </div>
        </div>

        {/* Tab Switcher: 4 Tabs for Admin Attendance Management */}
        <div className="flex items-center bg-white p-1 rounded-full border border-[#172B5018] shadow-2xs self-start 2xl:self-auto overflow-x-auto max-w-full">
          {[
            { id: 'student_attendance', label: 'Student Register' },
            { id: 'coach_attendance', label: 'Coach Attendance' },
            { 
              id: 'leave_requests', 
              label: `Leave Requests${pendingLeavesCount > 0 ? ` (${pendingLeavesCount})` : ''}` 
            },
            { 
              id: 'compensation_management', 
              label: `Compensation Management${pendingCompCount > 0 ? ` (${pendingCompCount})` : ''}` 
            },
            {
              id: 'faculty_issues',
              label: `Faculty Issues${facultyIssues.openCount > 0 ? ` (${facultyIssues.openCount})` : ''}`
            },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`inline-flex items-center justify-center px-3.5 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer ${
                currentTab === tab.id
                  ? 'bg-[#F4510B] text-white shadow-xs'
                  : 'text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* SUBTAB 1: Student Attendance Register */}
      {currentTab === 'student_attendance' && (
        <AttendanceManagement />
      )}

      {/* SUBTAB 4: Coach Attendance Calendar */}
      {currentTab === 'coach_attendance' && (
        <CoachAttendanceCalendar portalRole="admin" />
      )}

      {/* SUBTAB 5: Leave Requests (Centralized Student Leaves & Coach Leaves) */}
      {currentTab === 'leave_requests' && (
        <AdminLeaveManagementTab initialTab={activeSubTab === 'coach_leaves' ? 'coach_leaves' : 'student_leaves'} />
      )}

      {/* SUBTAB 7: Faculty issues reported by the Super Coach */}
      {currentTab === 'faculty_issues' && (
        <AdminFacultyIssuesTab />
      )}

      {/* SUBTAB 6: Compensation Class Management */}
      {currentTab === 'compensation_management' && (
        <AdminCompensationSlotManager />
      )}
    </div>
  );
}
