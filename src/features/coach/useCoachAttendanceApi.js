// Student attendance of the Coach portal: the roster of one session, the coach's own marks, and submitting marks.
import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getSessionRoster, listAttendance, markAttendance } from '../../services/attendance';
import { addDaysIso } from '../scheduling/sessionAdapter';
import { todayLocalIso } from '../scheduling/batchAdapter';
import { ageInYears } from './ageInYears';

const APPROVAL_TO_UI = { PENDING: 'Pending Admin Approval', APPROVED: 'Approved', REJECTED: 'Rejected' };
const MARK_TO_UI = { PRESENT: 'Present', ABSENT: 'Absent' };
const MARK_TO_API = { Present: 'PRESENT', Absent: 'ABSENT' };

export function useCoachAttendanceApi(sessionId) {
  const qc = useQueryClient();
  const today = todayLocalIso();

  const rosterQuery = useQuery({
    queryKey: ['coach-portal', 'session-roster', sessionId],
    queryFn: () => getSessionRoster(sessionId),
    enabled: Boolean(sessionId),
  });
  const marksQuery = useQuery({
    queryKey: ['coach-portal', 'marks', today],
    queryFn: () => listAttendance({ from: addDaysIso(today, -46), to: addDaysIso(today, 14) }),
  });

  /** The kids expected at the session, in the shape the register shows. */
  const students = useMemo(() => {
    const roster = rosterQuery.data;
    if (!roster) return [];
    return roster.rows.map((r) => ({
      id: r.childId,
      name: r.name,
      rollNo: r.code,
      status: 'Active',
      center: roster.session.center.name,
      batchName: roster.session.batch.name,
      isMakeup: r.kind === 'COMPENSATION',
      fromCenter: r.fromCenter,
      age: ageInYears(r.profile?.dob),
      gender: r.profile?.gender ? r.profile.gender[0] + r.profile.gender.slice(1).toLowerCase() : undefined,
      specialNeeds: Boolean(r.profile?.specialNeeds),
      parentName: r.profile?.parentName || undefined,
      parentPhone: r.profile?.parentPhone || undefined,
    }));
  }, [rosterQuery.data]);

  /** The coach's marks of the last weeks, in the shape the register and its history use. */
  const records = useMemo(
    () =>
      (marksQuery.data || []).map((m) => ({
        id: m.id,
        studentId: m.child.id,
        childId: m.child.id,
        studentName: m.child.name,
        date: m.session.sessionDate,
        batchId: m.session.batch.id,
        batchName: m.session.batch.name,
        status: MARK_TO_UI[m.status],
        approvalStatus: APPROVAL_TO_UI[m.approvalStatus],
        rejectionReason: m.reviewNote || '',
        markedBy: m.coachName || '',
      })),
    [marksQuery.data],
  );

  /** Resolves to `{ success, error? }`. `marks` is [{ childId, status: 'Present' | 'Absent' }]. */
  const submit = useCallback(
    async (targetSessionId, marks) => {
      try {
        await markAttendance({ sessionId: targetSessionId, entries: marks.map((m) => ({ childId: m.childId, status: MARK_TO_API[m.status] })) });
        await qc.invalidateQueries({ queryKey: ['coach-portal'] });
        return { success: true };
      } catch (error) {
        return { success: false, error: error.message };
      }
    },
    [qc],
  );

  return { students, records, roster: rosterQuery.data || null, isLoading: rosterQuery.isLoading || marksQuery.isLoading, submit };
}
