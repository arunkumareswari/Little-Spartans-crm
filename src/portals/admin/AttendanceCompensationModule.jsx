import React, { useEffect } from 'react';
import { useCrm } from '../../context/CrmContext';
import PageHeader from '../../components/common/PageHeader';
import AttendanceManagement from './AttendanceManagement';
import CoachAttendanceCalendar from '../common/CoachAttendanceCalendar';
import AdminLeaveManagementTab from './AdminLeaveManagementTab';
import AdminCompensationPage from './AdminCompensationPage';
import AdminFacultyIssuesTab from './AdminFacultyIssuesTab';

/** The attendance pages. Each has its own entry in the sidebar, so there is no tab bar here. */
export default function AttendanceCompensationModule() {
  const { currentView, activeSubTab, setActiveSubTab } = useCrm();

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

  return (
    <div className="space-y-6">
      <PageHeader title={currentTab === 'student_attendance' ? 'Kids Attendance' : undefined} />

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
        <AdminCompensationPage />
      )}
    </div>
  );
}
