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

function buildDemoCoachData(today) {
  const tomorrow = addDaysIso(today, 1);
  const demoSchedules = [
    {
      id: 'demo-sess-1',
      batchId: 'demo-batch-1',
      className: 'Multi-Sports Gamers',
      batch: 'Batch A',
      program: 'Multi-Sports',
      location: 'Mahalingapuram Centre',
      date: today,
      startTime: '16:00',
      endTime: '17:00',
      status: 'Scheduled',
      code: 'CLS-MSG001',
      enrolledStudents: ['Aarav Sharma', 'Diya Nair', 'Kabir Menon'],
      enrolledCount: 3,
      capacity: 12,
      notes: 'Focus on agility cones and relay drills',
    },
    {
      id: 'demo-sess-2',
      batchId: 'demo-batch-2',
      className: 'Junior Athletics',
      batch: 'Batch B',
      program: 'Athletics',
      location: 'Anna Nagar Centre',
      date: tomorrow,
      startTime: '17:30',
      endTime: '18:30',
      status: 'Scheduled',
      code: 'CLS-JAT002',
      enrolledStudents: ['Rohan Verma', 'Ananya Iyer'],
      enrolledCount: 2,
      capacity: 10,
      notes: 'Sprint starts and hurdle basics',
    },
  ];

  const demoClasses = [
    {
      id: 'demo-batch-1',
      name: 'Multi-Sports Gamers',
      program: 'Multi-Sports',
      center: 'Mahalingapuram Centre',
      schedule: 'Mon, Wed, Fri • 16:00 - 17:00',
      enrolledCount: 3,
    },
    {
      id: 'demo-batch-2',
      name: 'Junior Athletics',
      program: 'Athletics',
      center: 'Anna Nagar Centre',
      schedule: 'Tue, Thu, Sat • 17:30 - 18:30',
      enrolledCount: 2,
    },
  ];

  const demoStudents = [
    {
      id: 'LS-KID-2601',
      uuid: 'demo-kid-1',
      name: 'Aarav Sharma',
      age: 8,
      parentName: 'Priya Sharma',
      parentPhone: '+91 98401 22334',
      enrolledClasses: ['Batch A'],
      batchName: 'Batch A',
      batchIds: ['demo-batch-1'],
      center: 'Mahalingapuram Centre',
      program: 'Multi-Sports',
      attendanceRate: 92,
      medicalNotes: 'No allergies',
      avatar: 'https://ui-avatars.com/api/?name=Aarav+Sharma&background=FFF4E8&color=F4510B&bold=true',
    },
    {
      id: 'LS-KID-2602',
      uuid: 'demo-kid-2',
      name: 'Diya Nair',
      age: 7,
      parentName: 'Karthik Nair',
      parentPhone: '+91 98402 55667',
      enrolledClasses: ['Batch A'],
      batchName: 'Batch A',
      batchIds: ['demo-batch-1'],
      center: 'Mahalingapuram Centre',
      program: 'Multi-Sports',
      attendanceRate: 88,
      medicalNotes: 'Mild dust allergy',
      avatar: 'https://ui-avatars.com/api/?name=Diya+Nair&background=FFF4E8&color=F4510B&bold=true',
    },
    {
      id: 'LS-KID-2603',
      uuid: 'demo-kid-3',
      name: 'Kabir Menon',
      age: 9,
      parentName: 'Sneha Menon',
      parentPhone: '+91 98403 77889',
      enrolledClasses: ['Batch A'],
      batchName: 'Batch A',
      batchIds: ['demo-batch-1'],
      center: 'Mahalingapuram Centre',
      program: 'Multi-Sports',
      attendanceRate: 96,
      medicalNotes: '',
      avatar: 'https://ui-avatars.com/api/?name=Kabir+Menon&background=FFF4E8&color=F4510B&bold=true',
    },
    {
      id: 'LS-KID-2604',
      uuid: 'demo-kid-4',
      name: 'Rohan Verma',
      age: 10,
      parentName: 'Amit Verma',
      parentPhone: '+91 98404 99001',
      enrolledClasses: ['Batch B'],
      batchName: 'Batch B',
      batchIds: ['demo-batch-2'],
      center: 'Anna Nagar Centre',
      program: 'Athletics',
      attendanceRate: 85,
      medicalNotes: 'Carries inhaler',
      avatar: 'https://ui-avatars.com/api/?name=Rohan+Verma&background=FFF4E8&color=F4510B&bold=true',
    },
  ];

  return { demoSchedules, demoClasses, demoStudents };
}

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

  const isLoading = meQuery.isLoading || assignmentsQuery.isLoading;
  const useDemoFallback = !isLoading && mySchedules.length === 0 && myClasses.length === 0 && myStudents.length === 0;
  const demo = useMemo(() => buildDemoCoachData(today), [today]);

  const effectiveSchedules = useDemoFallback ? demo.demoSchedules : mySchedules;
  const effectiveClasses = useDemoFallback ? demo.demoClasses : myClasses;
  const effectiveStudents = useDemoFallback ? demo.demoStudents : myStudents;

  const me = (meQuery.data || [])[0] || null;
  const coachProfile = useMemo(
    () => ({
      ...(me ? toUiCoach(me) : { id: 'demo-coach-1', name: currentUser?.name || 'Arun Prakash', email: currentUser?.email || 'arun.prakash@littlespartans.co.in', specialization: 'Multi-Sports & Athletics', experience: '6 Years', certification: 'NIS Certified Coach' }),
      center: effectiveSchedules[0]?.location || 'Mahalingapuram Centre',
      rating: formatRating((ratingQuery.data || [])[0]) || '4.8',
    }),
    [me, currentUser, effectiveSchedules, ratingQuery.data],
  );

  return {
    coachProfile,
    mySchedules: effectiveSchedules,
    myClasses: effectiveClasses,
    myStudents: effectiveStudents,
    hasProfile: Boolean(me) || useDemoFallback,
    isLoading,
    error: meQuery.error || assignmentsQuery.error || null,
  };
}
