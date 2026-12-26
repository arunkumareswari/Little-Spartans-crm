// API data for the tabs of the student profile page, under the field names the page already reads.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { listAttendance } from '../../services/attendance';
import { listBookings } from '../../services/compensation';
import { addKidComment, getKid, listKidComments } from '../../services/kids';
import { listAllBatches } from '../../services/batches';
import { DAYS, to12h } from '../programs/batchPageAdapter';

const PHASE = { PENDING: 'Pending Payment', UPCOMING: 'Upcoming', RUNNING: 'Active', ENDED: 'Ended', WITHDRAWN: 'Withdrawn' };


export function useKidProfileApi(kidId) {
  const detail = useQuery({ queryKey: ['kids', 'detail', kidId], queryFn: () => getKid(kidId), enabled: Boolean(kidId) });
  const attendance = useQuery({ queryKey: ['kids', 'attendance', kidId], queryFn: () => listAttendance({ childId: kidId }), enabled: Boolean(kidId) });
  const bookings = useQuery({ queryKey: ['kids', 'makeups', kidId], queryFn: () => listBookings({ childId: kidId }), enabled: Boolean(kidId) });

  // The batch's days, time and regular coaches.
  const batches = useQuery({ queryKey: ['kids', 'batches'], queryFn: listAllBatches, enabled: Boolean(kidId), staleTime: 60_000 });
  const batchById = new Map((batches.data || []).map((b) => [b.id, b]));

  const qc = useQueryClient();
  const comments = useQuery({ queryKey: ['kids', 'comments', kidId], queryFn: () => listKidComments(kidId), enabled: Boolean(kidId) });

  return {
    loadError: detail.error || attendance.error || bookings.error || comments.error || null,
    comments: (comments.data || []).map((c) => ({ id: c.id, text: c.body, author: c.authorName, timestamp: new Date(c.createdAt).toLocaleString('en-GB') })),
    addComment: async (text) => {
      await addKidComment(kidId, text);
      await qc.invalidateQueries({ queryKey: ['kids', 'comments', kidId] });
    },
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
      programId: e.program.id,
      planId: e.plan?.id || '',
      plan: e.plan?.name || '',
      batch: e.batch.name,
      center: e.center.name,
      startDate: e.startDate,
      endDate: e.endDate,
      version: e.version,
      // Not renewed and no later enrolment in the same program.
      canRenew: (e.phase === 'ENDED' || e.phase === 'RUNNING') && !e.renewedById && !(detail.data.enrolments.some((o) => o.program.id === e.program.id && o.phase !== 'WITHDRAWN' && o.startDate > e.startDate)),
      status: PHASE[e.phase] || e.phase,
      totalSessions: e.sessionsTotal,
      completedSessions: e.sessionsLeft === null ? null : e.sessionsTotal - e.sessionsLeft,
      sessionsLeft: e.sessionsLeft,
      ...(() => {
        const b = batchById.get(e.batch.id);
        if (!b) return { schedule: '', coaches: [] };
        return {
          schedule: `${b.daysOfWeek.map((d) => DAYS[d - 1]).join(', ')} • ${to12h(b.startTime)} - ${to12h(b.endTime)}`,
          coaches: [b.defaultCoach?.name, b.defaultCoach2?.name].filter(Boolean),
        };
      })(),
    })),
  };
}
