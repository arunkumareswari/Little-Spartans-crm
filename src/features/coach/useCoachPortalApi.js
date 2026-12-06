// Data of the Coach portal (My Batches and the lists the other coach pages share), read from the API.
// A coach sees only their own: their sessions come from coach assignments, kids from the session rosters.
import { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { listMyAssignments } from '../../services/assignments';
import { listAllCoaches } from '../../services/coaches';
import { listCoachRatings } from '../../services/coachRatings';
import { formatRating } from '../people/coachRatings';
import { getSessionRoster } from '../../services/attendance';
import { toUiCoach } from '../people/coachAdapter';
import { toUiSession } from '../scheduling/sessionAdapter';
import { addDaysIso } from '../scheduling/sessionAdapter';
import { todayLocalIso } from '../scheduling/batchAdapter';
import { ageInYears } from './ageInYears';

const PAST_DAYS = 14;
const FUTURE_DAYS = 28;
const NONE = [];

export function useCoachPortalApi(enabled = true) {
  const { currentUser } = useCrm();
  const today = todayLocalIso();

  const meQuery = useQuery({ queryKey: ['coach-portal', 'me'], queryFn: listAllCoaches, enabled });
  const ratingQuery = useQuery({ queryKey: ['coach-portal', 'rating'], queryFn: () => listCoachRatings(), enabled });
  const assignmentsQuery = useQuery({
    queryKey: ['coach-portal', 'assignments', today],
    queryFn: () => listMyAssignments(addDaysIso(today, -PAST_DAYS), addDaysIso(today, FUTURE_DAYS)),
    enabled,
  });

  const assignments = assignmentsQuery.data || NONE;
  const sessions = useMemo(() => {
    const seen = new Set();
    return assignments.filter((a) => (seen.has(a.session.id) ? false : seen.add(a.session.id))).map((a) => a.session);
  }, [assignments]);

  // One roster per batch: the next session (or the last one when none is ahead).
  const rosterSessions = useMemo(() => {
    const byBatch = new Map();
    for (const s of [...sessions].sort((a, b) => a.sessionDate.localeCompare(b.sessionDate))) {
      const current = byBatch.get(s.batch.id);
      const ahead = s.sessionDate >= today;
      if (!current || (ahead && (current.sessionDate < today || s.sessionDate < current.sessionDate)) || (!ahead && current.sessionDate < today)) byBatch.set(s.batch.id, s);
    }
    return [...byBatch.values()];
  }, [sessions, today]);
  const rosterQueries = useQueries({
    queries: rosterSessions.map((s) => ({ queryKey: ['coach-portal', 'roster', s.id], queryFn: () => getSessionRoster(s.id) })),
  });
  // useQueries returns a new array on every render, so the memo below is keyed on when each roster last changed.
  const rosterStamp = rosterQueries.map((q) => q.dataUpdatedAt).join(',');
  const rosterOfBatch = useMemo(() => {
    const map = new Map();
    rosterSessions.forEach((s, i) => {
      if (rosterQueries[i]?.data) map.set(s.batch.id, rosterQueries[i].data);
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rosterSessions, rosterStamp]);

  const mySchedules = useMemo(
    () =>
      sessions
        .map((s) => {
          const roster = rosterOfBatch.get(s.batch.id);
          const names = roster ? roster.rows.map((r) => r.name) : [];
          return { ...toUiSession(s), startAt: s.startAt, endAt: s.endAt, code: `CLS-${s.id.slice(-6).toUpperCase()}`, batch: s.batch.name, enrolledStudents: names, enrolledCount: names.length, capacity: null, notes: '' };
        })
        .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime)),
    [sessions, rosterOfBatch],
  );

  const myClasses = useMemo(() => {
    const byBatch = new Map();
    for (const s of mySchedules) {
      const entry = byBatch.get(s.batchId) || { id: s.batchId, name: s.className, program: s.program, center: s.location, days: new Set(), time: `${s.startTime} - ${s.endTime}`, enrolledCount: s.enrolledCount };
      entry.days.add(s.date ? new Date(`${s.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) : '');
      byBatch.set(s.batchId, entry);
    }
    return [...byBatch.values()].map(({ days, time, ...rest }) => ({ ...rest, schedule: `${[...days].filter(Boolean).join(', ')} • ${time}` }));
  }, [mySchedules]);

  const myStudents = useMemo(() => {
    const byChild = new Map();
    for (const [, roster] of rosterOfBatch) {
      for (const r of roster.rows) {
        const kid = byChild.get(r.childId) || { id: r.code, uuid: r.childId, name: r.name, age: ageInYears(r.profile?.dob), parentName: r.profile?.parentName || undefined, parentPhone: r.profile?.parentPhone || undefined, enrolledClasses: [], batchIds: [], center: roster.session.center.name, program: roster.session.program.name };
        kid.enrolledClasses.push(roster.session.batch.name);
        kid.batchIds.push(roster.session.batch.id);
        byChild.set(r.childId, kid);
      }
    }
    return [...byChild.values()];
  }, [rosterOfBatch]);

  const me = (meQuery.data || [])[0] || null;
  const coachProfile = useMemo(
    () => ({
      ...(me ? toUiCoach(me) : { id: '', name: currentUser?.name || '', email: currentUser?.email || '', specialization: '', experience: '', certification: '' }),
      center: mySchedules[0]?.location || '',
      rating: formatRating((ratingQuery.data || [])[0]),
    }),
    [me, currentUser, mySchedules, ratingQuery.data],
  );

  return {
    coachProfile,
    mySchedules,
    myClasses,
    myStudents,
    hasProfile: Boolean(me),
    isLoading: meQuery.isLoading || assignmentsQuery.isLoading,
    error: meQuery.error || assignmentsQuery.error || null,
  };
}
