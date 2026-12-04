// Data and actions of the Class Schedules page: the generated timetable, its coaches, cancel and reschedule.
// Every action resolves to a result and shows its own error toast, so the page keeps its handlers simple.
import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { cancelSession, getSession, listAssignments, listSessions, rescheduleSession } from '../../services/sessions';
import { groupBySession, toUiSession, windowFor } from './sessionAdapter';

export function useClassSchedulesApi(focusDate) {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const { from, to } = useMemo(() => windowFor(focusDate), [focusDate]);

  const sessionsQuery = useQuery({ queryKey: ['sessions', from, to], queryFn: () => listSessions(from, to) });
  const assignmentsQuery = useQuery({ queryKey: ['assignments', 'list', from, to], queryFn: () => listAssignments(from, to) });

  const sessions = useMemo(() => {
    const byId = groupBySession(assignmentsQuery.data || []);
    const now = new Date();
    return (sessionsQuery.data || []).map((s) => toUiSession(s, byId.get(s.id) || [], now));
  }, [sessionsQuery.data, assignmentsQuery.data]);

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

  const refresh = useCallback(
    () => Promise.all([qc.invalidateQueries({ queryKey: ['sessions'] }), qc.invalidateQueries({ queryKey: ['assignments'] }), qc.invalidateQueries({ queryKey: ['batches'] })]),
    [qc],
  );

  /** Cancels one upcoming session (parents are told; a make-up credit is optional). Resolves to true on success. */
  const cancel = useCallback(
    async (session, { reason, grantCompCredit }) => {
      const { ok } = await attempt(() => cancelSession(session.id, { confirm: true, reason, grantCompCredit }));
      if (!ok) return false;
      await refresh();
      addToast(`${session.className} on ${session.date} cancelled.`, 'success');
      return true;
    },
    [addToast, attempt, refresh],
  );

  /** Moves one upcoming session to another day or time; its coaches follow. Resolves to true on success. */
  const reschedule = useCallback(
    async (session, { date, startTime, endTime, reason }) => {
      const { ok } = await attempt(() =>
        rescheduleSession(session.id, { confirm: true, reason, date, startTime, ...(endTime ? { endTime } : {}) }),
      );
      if (!ok) return false;
      await refresh();
      addToast(`${session.className} moved to ${date} at ${startTime}.`, 'success');
      return true;
    },
    [addToast, attempt, refresh],
  );

  /** The session with the sessions it was moved to or from. Resolves to the detail or null. */
  const loadDetail = useCallback(
    async (session) => {
      const { ok, value } = await attempt(() => getSession(session.id));
      return ok ? value : null;
    },
    [attempt],
  );

  return {
    sessions,
    window: { from, to },
    loading: sessionsQuery.isLoading || assignmentsQuery.isLoading,
    loadError: sessionsQuery.error || assignmentsQuery.error || null,
    cancel,
    reschedule,
    loadDetail,
  };
}
