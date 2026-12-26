// Live data of the Admin dashboard, put together from the data of the pages it summarises.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAttendanceApi } from '../attendance/useAttendanceApi';
import { useCoachCalendarApi } from '../attendance/useCoachRegisterApi';
import { useWaitingCompensation } from '../attendance/useWaitingCompensation';
import { useEnquiryApi } from '../enquiries/useEnquiryApi';
import { recentActivity } from '../../services/academyCalendar';
import { listAssignments } from '../../services/sessions';
import { todayLocalIso } from '../scheduling/batchAdapter';

/** "compensation.slot_create" -> "Compensation: slot create" */
const sentence = (action) => {
  const [area, ...rest] = action.split('.');
  const words = (value) => value.replace(/_/g, ' ');
  return `${words(area).replace(/^./, (c) => c.toUpperCase())}: ${words(rest.join(' '))}`;
};

export function useDashboardApi() {
  const today = todayLocalIso();
  const attendance = useAttendanceApi();
  const coaches = useCoachCalendarApi();
  const comp = useWaitingCompensation();
  const leads = useEnquiryApi();
  const activityQuery = useQuery({ queryKey: ['settings', 'activity'], queryFn: recentActivity });
  const assignmentsQuery = useQuery({ queryKey: ['sessions', 'assignments', today, today], queryFn: () => listAssignments(today, today) });

  const classSchedules = useMemo(() => {
    const lead = new Map();
    for (const a of assignmentsQuery.data || []) {
      if (!lead.has(a.session.id) || a.role === 'COACH_1') lead.set(a.session.id, a.coach);
    }
    return attendance.data.classSchedules.map((s) => ({ ...s, coachId: lead.get(s.id)?.id || '', coachName: lead.get(s.id)?.name || '' }));
  }, [attendance.data.classSchedules, assignmentsQuery.data]);

  return {
    loadError: attendance.loadError || coaches.loadError || comp.error || leads.error || null,
    centers: attendance.data.locations,
    programs: leads.programs,
    saveEnquiry: leads.saveEnquiry,
    data: {
      locations: attendance.data.locations,
      programs: attendance.data.programs,
      students: attendance.data.students,
      attendanceRecords: attendance.data.attendanceRecords,
      classSchedules,
      coachAttendanceRecords: coaches.data.coachAttendanceRecords,
      coachLeaveRequests: coaches.data.coachLeaveRequests,
      studentLeaveRequests: [],
      compensationRequests: comp.waiting.map((c) => ({ id: c.id, status: 'Pending Allocation' })),
      enquiries: leads.enquiries,
      demos: leads.demos,
      programEnrollments: [],
      notifications: [],
      settingsAuditLogs: (activityQuery.data || []).map((a) => ({
        id: a.id,
        action: sentence(a.action),
        field: a.actorName || '',
        timestamp: a.createdAt,
      })),
    },
  };
}
