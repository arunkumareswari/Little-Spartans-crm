// Super Coach: who coaches which session. Reads the timetable and writes coach assignments (BR-23).
// Every action resolves to a result and shows its own error toast, so the screen keeps its handlers simple.
import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { assignCoach, changeAssignment, getAvailability, removeAssignment } from '../../services/assignments';
import { useClassSchedulesApi } from './useClassSchedulesApi';

export function useSuperCoachAssignApi(focusDate) {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const timetable = useClassSchedulesApi(focusDate);

  const attempt = useCallback(
    async (call) => {
      try {
        return { ok: true, value: await call() };
      } catch (error) {
        addToast(error.message || 'Something went wrong. Please try again.', 'error');
        return { ok: false };
      }
    },
    [addToast],
  );
  const refresh = useCallback(() => Promise.all([qc.invalidateQueries({ queryKey: ['assignments'] }), qc.invalidateQueries({ queryKey: ['sessions'] })]), [qc]);

  /** Free, busy and on-leave coaches for a session. Resolves to a list (empty on error). */
  const loadAvailability = useCallback(
    async (session) => {
      const { ok, value } = await attempt(() => getAvailability(session.id));
      return ok ? value : [];
    },
    [attempt],
  );

  /** Gives a coach a role on one session, or on every session of its batch between two dates. Resolves to true on success. */
  const assign = useCallback(
    async ({ coachId, role, session, range }) => {
      const body = range
        ? { coachId, role, batchId: session.batchId, from: range.from, to: range.to, ...(range.weekdays?.length ? { weekdays: range.weekdays } : {}) }
        : { coachId, role, sessionIds: [session.id] };
      const { ok, value } = await attempt(() => assignCoach(body));
      if (!ok) return false;
      await refresh();
      const parts = [`${value.created} session${value.created === 1 ? '' : 's'} assigned`];
      if (value.alreadyAssigned) parts.push(`${value.alreadyAssigned} already had this coach`);
      if (value.skipped) parts.push(`${value.skipped} skipped (past, cancelled or holiday)`);
      addToast(`${parts.join(', ')}.`, value.created ? 'success' : 'info');
      return true;
    },
    [addToast, attempt, refresh],
  );

  /** Swaps the coach or changes the role of one assignment. A reason is required. */
  const change = useCallback(
    async (assignmentId, patch, reason) => {
      const { ok } = await attempt(() => changeAssignment(assignmentId, { confirm: true, reason, ...patch }));
      if (!ok) return false;
      await refresh();
      addToast('Assignment updated.', 'success');
      return true;
    },
    [addToast, attempt, refresh],
  );

  const remove = useCallback(
    async (assignmentId, reason) => {
      const { ok } = await attempt(() => removeAssignment(assignmentId, { confirm: true, reason }));
      if (!ok) return false;
      await refresh();
      addToast('Coach removed from the session.', 'success');
      return true;
    },
    [addToast, attempt, refresh],
  );

  return { ...timetable, loadAvailability, assign, change, remove };
}
