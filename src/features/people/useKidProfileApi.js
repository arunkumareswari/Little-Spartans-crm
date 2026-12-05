// API data for the tabs of the student profile page, under the field names the page already reads.
import { useQuery } from '@tanstack/react-query';
import { listAttendance } from '../../services/attendance';
import { listBookings } from '../../services/compensation';
import { getKid } from '../../services/kids';

const PHASE = { UPCOMING: 'Upcoming', RUNNING: 'Active', ENDED: 'Ended', WITHDRAWN: 'Withdrawn' };

export function useKidProfileApi(kidId) {
  const detail = useQuery({ queryKey: ['kids', 'detail', kidId], queryFn: () => getKid(kidId), enabled: Boolean(kidId) });
  const attendance = useQuery({ queryKey: ['kids', 'attendance', kidId], queryFn: () => listAttendance({ childId: kidId }), enabled: Boolean(kidId) });
  const bookings = useQuery({ queryKey: ['kids', 'makeups', kidId], queryFn: () => listBookings({ childId: kidId }), enabled: Boolean(kidId) });

  return {
    loadError: detail.error || attendance.error || bookings.error || null,
    attendance: (attendance.data || []).map((a) => ({
      id: a.id,
      status: a.status === 'PRESENT' ? 'Present' : 'Absent',
      approvalStatus: a.approvalStatus === 'APPROVED' ? 'Approved' : a.approvalStatus === 'REJECTED' ? 'Rejected' : 'Pending Admin Approval',
      date: a.session.sessionDate,
      batchName: a.session.batch.name,
      program: a.session.program.name,
      location: a.session.center.name,
    })),
    compensations: bookings.data || [],
    enrollments: (detail.data?.enrolments || []).map((e) => ({
      id: e.id,
      program: e.program.name,
      batch: e.batch.name,
      center: e.center.name,
      startDate: e.startDate,
      status: PHASE[e.phase] || e.phase,
      totalSessions: e.sessionsTotal,
      completedSessions: e.sessionsLeft === null ? 0 : e.sessionsTotal - e.sessionsLeft,
    })),
  };
}
