// Make-up (compensation) kids in the coach's own classes, read from the API.
// A make-up booked by the Admin puts the kid on that session's roster with kind COMPENSATION (CP-06), so the
// coach sees them in the rosters of the sessions they are assigned to and marks them like any other kid.
import { useMemo } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { listMyAssignments } from '../../services/assignments';
import { getSessionRoster, markAttendance } from '../../services/attendance';
import { addDaysIso, istTime } from '../scheduling/sessionAdapter';
import { todayLocalIso } from '../scheduling/batchAdapter';

// Same window (and query key) as useCoachPortalApi, so the assignments are fetched once.
const PAST_DAYS = 14;
const FUTURE_DAYS = 28;
const NONE = [];
const STATUS = { PRESENT: 'Completed', ABSENT: 'Absent', UNMARKED: 'Scheduled' };

export function useCoachMakeupsApi(enabled = true) {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const today = todayLocalIso();

  const assignmentsQuery = useQuery({
    queryKey: ['coach-portal', 'assignments', today],
    queryFn: () => listMyAssignments(addDaysIso(today, -PAST_DAYS), addDaysIso(today, FUTURE_DAYS)),
    enabled,
  });
  const sessions = useMemo(() => {
    const seen = new Set();
    return (assignmentsQuery.data || NONE)
      .map((a) => a.session)
      .filter((s) => s.status !== 'CANCELLED' && !seen.has(s.id) && seen.add(s.id));
  }, [assignmentsQuery.data]);

  const rosterQueries = useQueries({
    queries: sessions.map((s) => ({ queryKey: ['coach-portal', 'roster', s.id], queryFn: () => getSessionRoster(s.id), enabled })),
  });
  const stamp = rosterQueries.map((q) => q.dataUpdatedAt).join(',');

  const makeups = useMemo(
    () =>
      rosterQueries.flatMap((q) => {
        const roster = q.data;
        if (!roster) return NONE;
        const s = roster.session;
        return roster.rows
          .filter((r) => r.kind === 'COMPENSATION')
          .map((r) => ({
            id: `${s.id}-${r.childId}`,
            sessionId: s.id,
            childId: r.childId,
            studentId: r.code,
            studentName: r.name,
            status: STATUS[r.status] || 'Scheduled',
            date: s.sessionDate,
            replacementSlot: `${s.sessionDate} • ${istTime(s.startAt)} – ${istTime(s.endAt)} • ${s.batch.name}`,
            replacementProgram: s.program.name,
            program: s.program.name,
            location: s.center.name,
            canMark: roster.canMark,
            lockedReason: roster.lockedReason,
          }));
      }).sort((a, b) => a.replacementSlot.localeCompare(b.replacementSlot)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stamp],
  );

  /** Marks one make-up kid Present or Absent in that session's register (the same API as the class register). */
  const mark = async (makeup, status) => {
    try {
      await markAttendance({ sessionId: makeup.sessionId, entries: [{ childId: makeup.childId, status }] });
      addToast(`${makeup.studentName} marked ${status === 'PRESENT' ? 'Present' : 'Absent'}.`, 'success');
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false, error: error.message };
    } finally {
      await qc.invalidateQueries({ queryKey: ['coach-portal'] });
    }
  };

  return { makeups, mark, isLoading: assignmentsQuery.isLoading || rosterQueries.some((q) => q.isLoading) };
}
