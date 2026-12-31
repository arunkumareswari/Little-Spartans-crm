// API data for the Coach Attendance calendar and the Admin's Coach Leave list.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { coachPhotoUrl, coachRegister } from '../../services/coachAttendance';

/** Where the coach was, as a map link; nothing when the browser did not share the position. */
const mapUrl = (lat, lng) => (lat == null || lng == null ? null : `https://www.google.com/maps?q=${lat},${lng}`);
import { cancelCoachLeave, decideCoachLeave, listCoachLeaves, requestCoachLeave, resubmitCoachLeave, reviewCoachLeave } from '../../services/coachLeaves';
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

/** "10 Dec 2026, 10:52 pm" for a server timestamp. */
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }) : '');

export function toUiLeave(l) {
  return {
    id: l.id,
    coachId: l.coach.id,
    // What people read; `id` and `coachId` stay the server keys.
    code: `LV-${l.id.replace(/-/g, '').slice(-6).toUpperCase()}`,
    coachCode: l.coach.code,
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
    appliedOnLabel: when(l.createdAt),
    attachmentName: '',
    superCoachReview: l.scAt
      ? { decision: l.status === 'RETURNED' ? 'Returned' : l.status === 'REJECTED_BY_SUPER_COACH' ? 'Rejected' : l.status === 'APPROVED' && !l.adminAt ? 'Approved' : 'Recommended', timestamp: l.scAt, reviewerName: l.scByName || 'Super Coach', comments: l.scComment || '' }
      : null,
    adminReview: l.adminAt
      ? { decision: STATUS[l.status], timestamp: l.adminAt, reviewerName: l.adminByName || 'Admin', comments: l.adminComment || '' }
      : null,
  };
}

const toLeaveBody = (p) => ({
  ...(p.forCoachId ? { coachId: p.forCoachId } : {}), // LV-08: the Super Coach asking for a coach
  dateFrom: p.startDate,
  dateTo: p.endDate,
  leaveType: p.leaveType === 'Half Day' ? 'HALF_DAY' : 'FULL_DAY',
  ...(p.leaveType === 'Half Day' ? { half: String(p.halfDaySession || '').startsWith('Second') ? 'EVENING' : 'MORNING' } : {}),
  reason: p.reason,
});

/** Coach leave list (a coach gets their own), the Admin's final decision and the coach's own requests. */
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
        res.conflicts ? `Leave approved. The coach is off ${res.conflicts} class(es) in these dates: assign a replacement in Class Schedule.` : `Leave ${approve ? 'approved' : 'rejected'}.`,
        res.conflicts ? 'warning' : 'success',
      );
      await qc.invalidateQueries({ queryKey: ['coach-leaves'] });
      if (approve) await qc.invalidateQueries({ queryKey: ['sessions'] });
      return { success: true, request: { ...requests.find((r) => r.id === id), status } };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false };
    }
  };

  /** LV-03, the Super Coach: decision APPROVE | RECOMMEND | RETURN | REJECT; return and reject need a comment. */
  const review = async (id, { decision, comment }) => {
    try {
      const res = await reviewCoachLeave(id, { decision, ...(comment ? { comment } : {}) });
      if (decision === 'APPROVE' && res?.conflicts) {
        addToast(`Leave approved. The coach is off ${res.conflicts} class(es) in these dates: assign a replacement in Class Schedule.`, 'warning');
      } else {
        addToast(decision === 'APPROVE' ? 'Leave approved.' : decision === 'RECOMMEND' ? 'Sent to the Admin for the final answer.' : decision === 'RETURN' ? 'Returned to the coach for correction.' : 'Leave request rejected.', 'success');
      }
      await qc.invalidateQueries({ queryKey: ['coach-leaves'] });
      if (decision === 'APPROVE') await qc.invalidateQueries({ queryKey: ['sessions'] });
      return { success: true, request: null };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false };
    }
  };

  // The coach's own actions. `payload` is the form of the leave screen.
  const run = async (call, message) => {
    try {
      await call();
      addToast(message, 'success');
      await qc.invalidateQueries({ queryKey: ['coach-leaves'] });
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false };
    }
  };
  const apply = (payload) => run(() => requestCoachLeave(toLeaveBody(payload)), payload.forCoachId ? `Leave request added for ${payload.coachName}.` : 'Leave request sent for review.');
  const resubmit = (id, payload) => run(() => resubmitCoachLeave(id, toLeaveBody(payload)), 'Leave request corrected and resubmitted.');
  const withdraw = (id) => run(() => cancelCoachLeave(id), 'Leave request withdrawn.');

  return { requests, loadError: query.error || null, decide, review, apply, resubmit, withdraw };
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
      coaches: (coachesQuery.data || []).map((c) => ({ id: c.id, name: c.fullName, specialization: c.specialization || '', code: c.code })),
      // Past classes the coach never checked in to. Kept apart: everything else counts check-ins.
      coachMissedRecords: (register.data || [])
        .filter((r) => !r.checkInAt && r.status === 'MISSED')
        .map((r) => ({ id: `${r.session.id}-${r.coach.id}`, coachId: r.coach.id, coachName: r.coach.name, date: r.session.sessionDate, startIso: r.session.startAt, locationName: r.session.center.name })),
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
          checkInMap: mapUrl(r.checkInLat, r.checkInLng),
          checkOutMap: mapUrl(r.checkOutLat, r.checkOutLng),
          checkInPlace: r.checkInPlace || null,
          checkOutPlace: r.checkOutPlace || null,
          locationName: r.session.center.name,
          late: r.status === 'LATE',
          checkInPhoto: r.hasCheckInPhoto ? coachPhotoUrl(r.session.id, r.coach.id, 'check-in') : undefined,
          checkOutPhoto: r.hasCheckOutPhoto ? coachPhotoUrl(r.session.id, r.coach.id, 'check-out') : undefined,
          photoNote: [r.checkInPhotoNote, r.checkOutPhotoNote].filter(Boolean).join(' | ') || undefined,
        })),
      coachLeaveRequests: leave.requests,
    },
  };
}
