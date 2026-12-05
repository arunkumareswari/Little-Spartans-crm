// API data for the Coach Attendance calendar and the Admin's Coach Leave list.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { coachRegister } from '../../services/coachAttendance';
import { decideCoachLeave, listCoachLeaves } from '../../services/coachLeaves';
import { listAllCoaches } from '../../services/coaches';
import { listAllCenters } from '../../services/masterData';
import { todayLocalIso } from '../scheduling/batchAdapter';
import { addDaysIso, istTime } from '../scheduling/sessionAdapter';
import { to12h } from '../programs/batchPageAdapter';

const STATUS = {
  PENDING_SUPER_COACH: 'Pending Super Coach Review',
  RETURNED: 'Returned for Correction',
  REJECTED_BY_SUPER_COACH: 'Rejected by Super Coach',
  PENDING_ADMIN: 'Pending Admin Final Approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};
const HALF = { MORNING: 'First Half (Morning)', EVENING: 'Second Half (Evening)' };

export function toUiLeave(l) {
  return {
    id: l.id,
    coachId: l.coach.id,
    coachName: l.coach.name,
    location: '',
    center: '',
    startDate: l.dateFrom,
    endDate: l.dateTo,
    leaveType: l.leaveType === 'HALF_DAY' ? 'Half Day' : 'Full Day',
    halfDaySession: l.half ? HALF[l.half] : null,
    reason: l.reason,
    status: STATUS[l.status],
    appliedOn: l.createdAt,
    attachmentName: '',
    superCoachReview: l.scAt
      ? { decision: l.status === 'RETURNED' ? 'Returned' : l.status === 'REJECTED_BY_SUPER_COACH' ? 'Rejected' : 'Recommended', timestamp: l.scAt, reviewerName: 'Super Coach', comments: l.scComment || '' }
      : null,
    adminReview: l.adminAt
      ? { decision: STATUS[l.status], timestamp: l.adminAt, reviewerName: 'Admin', comments: l.adminComment || '' }
      : null,
  };
}

/** Admin's coach leave list and final decision. */
export function useCoachLeaveApi(enabled = true) {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const query = useQuery({ queryKey: ['coach-leaves'], queryFn: () => listCoachLeaves(), enabled });
  const requests = (query.data || []).map(toUiLeave);

  const decide = async (id, { status, reviewNotes }) => {
    try {
      const approve = status === 'Approved';
      const res = await decideCoachLeave(id, { decision: approve ? 'APPROVE' : 'REJECT', comment: reviewNotes });
      addToast(
        res.conflicts ? `Leave approved. ${res.conflicts} class(es) in these dates still have this coach: ask the Super Coach to reassign.` : `Leave ${approve ? 'approved' : 'rejected'}.`,
        res.conflicts ? 'warning' : 'success',
      );
      await qc.invalidateQueries({ queryKey: ['coach-leaves'] });
      return { success: true, request: { ...requests.find((r) => r.id === id), status } };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false };
    }
  };

  return { requests, loadError: query.error || null, decide };
}

/** Check-ins of the last 46 days and next two weeks, approved leave, coaches and centres. */
export function useCoachCalendarApi(enabled = true) {
  const from = addDaysIso(todayLocalIso(), -46);
  const to = addDaysIso(from, 62);
  const register = useQuery({ queryKey: ['coach-attendance', from, to], queryFn: () => coachRegister(from, to), enabled });
  const coachesQuery = useQuery({ queryKey: ['coaches', 'all'], queryFn: listAllCoaches, enabled });
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters, enabled });
  const leave = useCoachLeaveApi(enabled);
  const clock = (value) => (value ? to12h(istTime(value)).toLowerCase() : null);

  return {
    loadError: register.error || coachesQuery.error || leave.loadError || null,
    data: {
      academy: { centers: (centersQuery.data || []).filter((c) => c.status === 'ACTIVE').map((c) => c.name) },
      coaches: (coachesQuery.data || []).map((c) => ({ id: c.id, name: c.fullName, specialization: c.specialization || '' })),
      coachAttendanceRecords: (register.data || [])
        .filter((r) => r.checkInAt)
        .map((r) => ({
          id: `${r.session.id}-${r.coach.id}`,
          sessionId: r.session.id,
          status: r.checkOutAt ? 'completed' : 'checked_in',
          coachId: r.coach.id,
          coachName: r.coach.name,
          date: r.session.sessionDate,
          checkInTime: clock(r.checkInAt),
          checkInIso: r.checkInAt,
          checkOutTime: clock(r.checkOutAt),
          checkOutIso: r.checkOutAt,
          locationName: r.session.center.name,
          late: r.status === 'LATE',
        })),
      coachLeaveRequests: leave.requests,
    },
  };
}
