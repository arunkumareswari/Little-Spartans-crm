// Data of the Super Coach dashboard: centres, active coaches, today's classes, all from the API.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getAssignmentSummary } from '../../services/assignments';
import { listAllBatches } from '../../services/batches';
import { listAllCoaches } from '../../services/coaches';
import { listAllCenters } from '../../services/masterData';
import { toUiCoach } from '../people/coachAdapter';
import { addDaysIso } from './sessionAdapter';
import { todayLocalIso } from './batchAdapter';
import { useClassSchedulesApi } from './useClassSchedulesApi';

/** `selectedLocation` is a centre name or 'All'. */
export function useSuperCoachDashboardApi(selectedLocation) {
  const today = todayLocalIso();
  const to = addDaysIso(today, 28);
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });
  const batchesQuery = useQuery({ queryKey: ['batches', 'all'], queryFn: listAllBatches });
  const coachesQuery = useQuery({ queryKey: ['coaches'], queryFn: listAllCoaches });
  const summaryQuery = useQuery({ queryKey: ['assignments', 'summary', today, to], queryFn: () => getAssignmentSummary(today, to) });
  const timetable = useClassSchedulesApi(today);

  return useMemo(() => {
    const batches = (batchesQuery.data || []).filter((b) => b.status !== 'CLOSED');
    const load = new Map((summaryQuery.data?.coaches || []).map((c) => [c.coachId, c]));
    const inCenter = (name) => selectedLocation === 'All' || name === selectedLocation;

    const centers = (centersQuery.data || [])
      .filter((c) => c.status === 'ACTIVE')
      .map((c) => {
        const mine = batches.filter((b) => b.centerId === c.id);
        const coachIds = new Set();
        (summaryQuery.data?.coaches || []).forEach((k) => k.batches.some((b) => b.center === c.name) && coachIds.add(k.coachId));
        return { id: c.id, name: c.name, athletes: mine.reduce((n, b) => n + (b.enrolled || 0), 0), coaches: coachIds.size };
      });

    const coaches = (coachesQuery.data || [])
      .map(toUiCoach)
      .filter((c) => c.status === 'Active')
      .map((c) => {
        const l = load.get(c.uuid);
        return { ...c, sessions: l ? l.sessions : 0, centerNames: l ? [...new Set(l.batches.map((b) => b.center))] : [] };
      })
      .filter((c) => selectedLocation === 'All' || c.centerNames.includes(selectedLocation));

    const weekEnd = addDaysIso(today, 6);
    const todayClasses = timetable.sessions
      .filter((s) => s.date === today && s.statusCode === 'SCHEDULED' && inCenter(s.location))
      .map((s) => ({ id: s.id, startTime: s.startTime, className: s.className, location: s.location, coachName: s.coachNames || 'No coach yet' }));
    const weekSessions = timetable.sessions.filter((s) => s.date >= today && s.date <= weekEnd && s.statusCode === 'SCHEDULED' && inCenter(s.location)).length;

    return {
      loading: centersQuery.isLoading || batchesQuery.isLoading || coachesQuery.isLoading || timetable.loading,
      loadError: centersQuery.error || batchesQuery.error || coachesQuery.error || summaryQuery.error || timetable.loadError || null,
      centers,
      coaches,
      todayClasses,
      weekSessions,
    };
  }, [selectedLocation, today, centersQuery, batchesQuery, coachesQuery, summaryQuery, timetable]);
}
