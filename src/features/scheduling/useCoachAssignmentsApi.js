// Data of the Coach Assignments page: who covers which upcoming sessions. Read only for the admin (BR-23).
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getAssignmentSummary } from '../../services/assignments';
import { listAllBatches } from '../../services/batches';
import { listAllCoaches } from '../../services/coaches';
import { toUiCoach } from '../people/coachAdapter';
import { toUiTrainingBatch, todayLocalIso } from './batchAdapter';

export const WINDOW_DAYS = 28;

function addDaysIso(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

export function useCoachAssignmentsApi() {
  const from = todayLocalIso();
  const to = addDaysIso(from, WINDOW_DAYS);

  const summaryQuery = useQuery({ queryKey: ['assignments', 'summary', from, to], queryFn: () => getAssignmentSummary(from, to) });
  const batchesQuery = useQuery({ queryKey: ['batches', 'all'], queryFn: listAllBatches });
  const coachesQuery = useQuery({ queryKey: ['coaches'], queryFn: listAllCoaches });

  const summary = summaryQuery.data || { batches: [], coaches: [] };
  const batches = useMemo(() => (batchesQuery.data || []).map(toUiTrainingBatch), [batchesQuery.data]);
  const coaches = useMemo(() => (coachesQuery.data || []).map(toUiCoach).filter((c) => c.status === 'Active'), [coachesQuery.data]);

  // One row per batch, with its coverage (batches with no upcoming session still show, with zero).
  const rows = useMemo(() => {
    const byId = new Map(summary.batches.map((b) => [b.batchId, b]));
    return batches.map((b) => {
      const s = byId.get(b.id);
      return { ...b, upcoming: s ? s.sessions : 0, covered: s ? s.covered : 0, assigned: s ? s.coaches : [] };
    });
  }, [batches, summary.batches]);

  const workload = useMemo(() => new Map(summary.coaches.map((c) => [c.coachId, c])), [summary.coaches]);

  return {
    rows,
    coaches,
    workload,
    windowDays: WINDOW_DAYS,
    loading: summaryQuery.isLoading || batchesQuery.isLoading || coachesQuery.isLoading,
    loadError: summaryQuery.error || batchesQuery.error || coachesQuery.error || null,
  };
}
