// The Super Coach portal's shared data (dashboard, coaches, locations), from the API, under the names the screens use.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getAssignmentSummary } from '../../services/assignments';
import { listAllBatches } from '../../services/batches';
import { listCoachRatings } from '../../services/coachRatings';
import { listAllCoaches } from '../../services/coaches';
import { listEvaluations } from '../../services/evaluations';
import { listAllCenters } from '../../services/masterData';
import { useCoachCalendarApi } from '../attendance/useCoachRegisterApi';
import { useEquipmentModuleApi } from '../equipment/useEquipmentModuleApi';
import { toUiCoach } from '../people/coachAdapter';
import { toLocation } from '../programs/programAdapter';
import { todayLocalIso } from '../scheduling/batchAdapter';
import { addDaysIso, weekdayName } from '../scheduling/sessionAdapter';
import { useClassSchedulesApi } from '../scheduling/useClassSchedulesApi';

const EVALUATION_STATUS = { DRAFT: 'Draft', SUBMITTED: 'Pending Review', CONFIRMED: 'Approved', RETURNED: 'Returned' };

export function useSuperCoachPortalApi() {
  const today = todayLocalIso();
  const to = addDaysIso(today, 28);
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });
  const batchesQuery = useQuery({ queryKey: ['batches', 'all'], queryFn: listAllBatches });
  const coachesQuery = useQuery({ queryKey: ['coaches'], queryFn: listAllCoaches });
  const summaryQuery = useQuery({ queryKey: ['assignments', 'summary', today, to], queryFn: () => getAssignmentSummary(today, to) });
  const ratingsQuery = useQuery({ queryKey: ['coach-ratings', 'all'], queryFn: () => listCoachRatings() });
  const evaluationsQuery = useQuery({ queryKey: ['evaluations', 'all'], queryFn: () => listEvaluations() });
  const timetable = useClassSchedulesApi(today);
  const equipment = useEquipmentModuleApi(true, 'super_coach');
  const calendar = useCoachCalendarApi(true);

  const data = useMemo(() => {
    const batches = (batchesQuery.data || []).filter((b) => b.status !== 'CLOSED');
    const summary = summaryQuery.data?.coaches || [];

    const locations = (centersQuery.data || [])
      .filter((c) => c.status === 'ACTIVE')
      .map((c) => {
        const mine = batches.filter((b) => b.centerId === c.id);
        const coachIds = new Set(summary.filter((k) => k.batches.some((b) => b.center === c.name)).map((k) => k.coachId));
        return { ...toLocation(c), athletes: mine.reduce((n, b) => n + (b.enrolled || 0), 0), batches: mine.length, coachCount: coachIds.size };
      });

    // Newest first, so the first rating seen is the coach's latest.
    const rating = new Map();
    (ratingsQuery.data || []).forEach((r) => !rating.has(r.coach.id) && rating.set(r.coach.id, r));
    const load = new Map(summary.map((k) => [k.coachId, k]));
    const batchOf = new Map(batches.map((b) => [b.id, b]));
    // Every coach (Active, On Leave, Inactive); the dashboard keeps the active ones.
    const coaches = (coachesQuery.data || []).map((raw) => {
      const c = toUiCoach(raw);
      const l = load.get(c.uuid);
      const centerNames = l ? [...new Set(l.batches.map((b) => b.center))] : [];
      return {
        ...c,
        joinedOn: raw.joinedOn,
        center: centerNames[0] || '',
        centerNames,
        assignedLocations: centerNames,
        // Batches they are assigned to in the next four weeks.
        batchesList: l ? l.batches.map((b) => ({ ...b, program: batchOf.get(b.id)?.program?.name || '' })) : [],
        sessions: l ? l.sessions : 0,
        rating: rating.get(c.uuid)?.overall ?? null,
        ratingNote: rating.get(c.uuid)?.note ?? null,
      };
    });

    const classSchedules = timetable.sessions.map((s) => ({
      id: s.id,
      date: s.date,
      weekday: weekdayName(s.date),
      startTime: s.startTime,
      endTime: s.endTime,
      timingDisplay: `${s.startTime} – ${s.endTime}`,
      status: s.status,
      location: s.location,
      program: s.program,
      batch: s.className,
      className: s.className,
      batchId: s.batchId,
      coachId: s.coaches[0]?.id || '',
      coachIds: s.coaches.map((c) => c.id),
      coachName: s.coachNames || 'Unassigned',
      venue: '',
    }));

    const evaluations = (evaluationsQuery.data || []).map((e) => ({
      id: e.id,
      status: EVALUATION_STATUS[e.status] || e.status,
      location: e.batch.centerName,
      score: e.status === 'CONFIRMED' ? e.overall : null,
      childName: e.child.name,
      coachId: e.coach.id,
      coachName: e.coach.name,
    }));

    return {
      locations,
      coaches,
      classSchedules,
      evaluations,
      equipment: equipment.data.equipment,
      equipmentReports: equipment.data.equipmentReports,
      coachAttendanceRecords: calendar.data.coachAttendanceRecords.map((r) => ({ ...r, classSessionId: r.sessionId })),
      coachLeaveRequests: calendar.data.coachLeaveRequests,
    };
  }, [centersQuery.data, batchesQuery.data, coachesQuery.data, summaryQuery.data, ratingsQuery.data, evaluationsQuery.data, timetable.sessions, equipment.data, calendar.data]);

  return {
    data,
    loadError: centersQuery.error || batchesQuery.error || coachesQuery.error || summaryQuery.error || evaluationsQuery.error || timetable.loadError || equipment.loadError || null,
  };
}
