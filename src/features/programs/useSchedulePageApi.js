// API data for the Class Schedules page (Admin and Super Coach), in the shapes and under the names the page already uses.
// Class changes are the Admin's; coaches are assigned by the Super Coach. The server enforces both.
import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { assignCoach, changeAssignment, getAvailability, listReplacements } from '../../services/assignments';
import { listAllBatches } from '../../services/batches';
import { addClasses, completeClass, copyDay, getClassPlan, saveClassDetails, saveDayNote } from '../../services/classPlan';
import { listAllCoaches } from '../../services/coaches';
import { listAllKids } from '../../services/kids';
import { listAllCenters, listAllPrograms } from '../../services/masterData';
import { cancelSession, listAssignments, listLeaveGaps, listSessions, rescheduleSession } from '../../services/sessions';
import { checkScheduleConflict } from '../../services/scheduleService';
import { todayLocalIso } from '../scheduling/batchAdapter';
import { addDaysIso, istTime, mondayOf } from '../scheduling/sessionAdapter';
import { toUiBatch } from './batchPageAdapter';
import { toLocation } from './programAdapter';
import { datesFor, toUiSchedule } from './scheduleAdapter';

const needReason = (reason, what) => {
  const text = String(reason || '').trim();
  if (text.length < 3) throw new Error(`Please give a reason for the ${what} (at least 3 characters).`);
  return text;
};

/**
 * @param focusDate  the day the page shows (YYYY-MM-DD)
 * @param replacementSessionId  the class whose replacement drawer is open: its coach availability (leave, clashes)
 *   comes from the server. The Admin and the Super Coach may read it.
 */
export function useSchedulePageApi(focusDate, replacementSessionId = null) {
  const qc = useQueryClient();
  const { addToast, currentPortal } = useCrm();
  const isSuperCoach = currentPortal === 'super_coach';

  // The server serves at most 62 days at once: the focused month with a week before it.
  const from = addDaysIso(mondayOf(`${focusDate.slice(0, 7)}-01`), -7);
  const to = addDaysIso(from, 62);

  const sessionsQuery = useQuery({ queryKey: ['sessions', from, to], queryFn: () => listSessions(from, to) });
  const planQuery = useQuery({ queryKey: ['sessions', 'plan', from, to], queryFn: () => getClassPlan(from, to) });
  const assignmentsQuery = useQuery({ queryKey: ['sessions', 'assignments', from, to], queryFn: () => listAssignments(from, to) });
  const leaveGapsQuery = useQuery({ queryKey: ['sessions', 'leave-gaps', from, to], queryFn: () => listLeaveGaps(from, to), retry: false });
  const batchesQuery = useQuery({ queryKey: ['batches', 'all'], queryFn: listAllBatches });
  const programsQuery = useQuery({ queryKey: ['programs', 'all'], queryFn: listAllPrograms });
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });
  const coachesQuery = useQuery({ queryKey: ['coaches', 'all'], queryFn: listAllCoaches, retry: false });
  const kidsQuery = useQuery({ queryKey: ['kids', 'all'], queryFn: listAllKids, enabled: !isSuperCoach });
  const availabilityQuery = useQuery({
    queryKey: ['sessions', 'availability', replacementSessionId],
    queryFn: () => getAvailability(replacementSessionId),
    enabled: Boolean(replacementSessionId),
    retry: false,
  });

  const replacementsQuery = useQuery({ queryKey: ['sessions', 'replacements'], queryFn: listReplacements });
  const REPLACEMENT_STATUS = { ACTIVE: 'Active', COMPLETED: 'Completed', CHANGED: 'Changed' };

  const batches = useMemo(() => (batchesQuery.data || []).filter((b) => b.status !== 'CLOSED'), [batchesQuery.data]);
  const classes = useMemo(() => batches.map((b) => toUiBatch(b)), [batches]);

  const classSchedules = useMemo(() => {
    const details = new Map((planQuery.data?.details || []).map((d) => [d.sessionId, d]));
    const coachesOf = new Map();
    for (const a of assignmentsQuery.data || []) {
      if (!coachesOf.has(a.session.id)) coachesOf.set(a.session.id, []);
      coachesOf.get(a.session.id).push(a);
    }
    const batchOf = new Map(batches.map((b) => [b.id, b]));
    const leaveOf = new Map((leaveGapsQuery.data || []).map((g) => [g.sessionId, g.coach]));
    return (sessionsQuery.data || [])
      .filter((s) => s.status !== 'RESCHEDULED')
      .map((s) => toUiSchedule(s, { details: details.get(s.id), assignments: coachesOf.get(s.id), batch: batchOf.get(s.batchId), istTime, leaveCoach: leaveOf.get(s.id) }));
  }, [sessionsQuery.data, planQuery.data, assignmentsQuery.data, leaveGapsQuery.data, batches]);

  const data = {
    classSchedules,
    classes,
    locations: (centersQuery.data || []).map(toLocation),
    programs: (programsQuery.data || []).map((p) => ({ id: p.id, name: p.name })),
    coaches: (coachesQuery.data || []).map((c) => ({ id: c.id, name: c.fullName, center: '' })),
    students: (kidsQuery.data || [])
      .filter((k) => k.current)
      .map((k) => ({ id: k.id, code: k.code, unifiedJourneyId: k.code, parentName: k.primaryGuardian?.name || '', name: [k.firstName, k.lastName].filter(Boolean).join(' '), batchId: k.current.batch.id, status: 'Active' })),
    scheduleDayNotes: Object.fromEntries((planQuery.data?.dayNotes || []).map((n) => [n.date, n.note])),
    coachReplacements: (replacementsQuery.data || []).map((r) => ({
      id: r.id.slice(-6).toUpperCase(),
      scheduleId: r.sessionId,
      date: r.sessionDate,
      startTime: istTime(r.startAt),
      endTime: istTime(r.endAt),
      location: r.centerName,
      batch: r.batchName,
      originalCoachId: r.originalCoach.id,
      originalCoachName: r.originalCoach.name,
      replacementCoachName: r.replacementCoach.name,
      reason: r.reason,
      assignedBy: r.assignedByName,
      assignedAt: r.assignedAt,
      assignmentId: r.assignmentId,
      status: REPLACEMENT_STATUS[r.status],
      attendanceStatus: r.attended ? 'Marked' : 'Pending',
    })),
  };

  const refresh = () => qc.invalidateQueries({ queryKey: ['sessions'] });
  const run = async (call, message) => {
    try {
      const note = await call();
      addToast(typeof note === 'string' ? note : message, 'success');
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false, error: error.message };
    } finally {
      await refresh();
    }
  };

  /** Admin or Super Coach: give the class this lead coach (adds, or swaps the one it has; a swap needs a reason). */
  const setCoach = async (schedule, coachId, reason) => {
    if (!coachId || coachId === schedule.coachId) return;
    if (schedule.assignmentId) await changeAssignment(schedule.assignmentId, { coachId, confirm: true, reason: needReason(reason, 'coach change') });
    else await assignCoach({ coachId, role: 'COACH_1', sessionIds: [schedule.id] });
  };
  /** Coach 2 of a class: adds, swaps (with a reason) or leaves it. */
  const setCoach2 = async (schedule, coachId, reason) => {
    const current = schedule.additionalCoaches?.[0];
    if (!coachId || coachId === current?.coachId) return;
    if (current?.assignmentId) await changeAssignment(current.assignmentId, { coachId, confirm: true, reason: needReason(reason, 'coach change') });
    else await assignCoach({ coachId, role: 'COACH_2', sessionIds: [schedule.id] });
  };
  /** New classes get the coaches chosen on the form; a coach on leave or busy then is reported, the classes stay. */
  const coachNewClasses = async (sessionIds, payload) => {
    const missed = [];
    for (const [coachId, role] of [[payload.coachId, 'COACH_1'], [payload.coach2Id, 'COACH_2']]) {
      if (!coachId || sessionIds.length === 0) continue;
      try {
        await assignCoach({ coachId, role, sessionIds });
      } catch (error) {
        missed.push(`${role === 'COACH_1' ? 'Coach 1' : 'Coach 2'}: ${error.message}`);
      }
    }
    if (missed.length) addToast(`Classes added, but a coach was not assigned. ${missed.join(' ')} Use Assign Coach on the class.`, 'warning');
  };

  const create = (payload) =>
    run(async () => {
      const batch = classes.find((c) => c.id === payload.batchId) || classes.find((c) => c.name === payload.batch && c.center === payload.location);
      if (!batch) throw new Error('Choose a batch of this location.');
      const dates = datesFor(payload, todayLocalIso());
      const res = await addClasses({
        batchId: batch.id,
        dates,
        startTime: payload.startTime,
        endTime: payload.endTime,
        title: payload.className || null,
        venue: payload.venue || null,
        notes: payload.notes || null,
      });
      await coachNewClasses(res.sessionIds || [], payload);
      if (payload.attachment) addToast('The attachment was not saved: file upload is not available yet.', 'warning');
      if (!res.created) throw new Error(`No class was added: ${res.skipped.map((s) => `${s.date} (${s.reason.toLowerCase()})`).join(', ')}.`);
      return `${res.created} class(es) added${res.skipped.length ? `, ${res.skipped.length} skipped (holiday or clash)` : ''}.`;
    });

  const update = (id, payload) => {
    const current = classSchedules.find((s) => s.id === id);
    return run(async () => {
      if (isSuperCoach) {
        if (payload.coachId && payload.coachId !== current.coachId) await setCoach(current, payload.coachId, payload.reason);
        await setCoach2(current, payload.coach2Id, payload.reason);
        return undefined;
      }
      if (payload.batch !== current.batch || payload.location !== current.location) {
        throw new Error('A class cannot move to another batch or location. Cancel it and add a new class.');
      }
      if (payload.coachId && payload.coachId !== current.coachId) await setCoach(current, payload.coachId, payload.reason); // before a move: the coach follows the class
      await setCoach2(current, payload.coach2Id, payload.reason);
      let target = id;
      if (payload.date !== current.date || payload.startTime !== current.startTime || payload.endTime !== current.endTime) {
        const reason = needReason(payload.reason, 'reschedule');
        const moved = await rescheduleSession(id, { confirm: true, reason, date: payload.date, startTime: payload.startTime, endTime: payload.endTime });
        target = moved.to.id;
      }
      await saveClassDetails(target, { title: payload.className || null, venue: payload.venue || null, notes: payload.notes || null });
      return undefined;
    }, 'Class updated.');
  };

  return {
    data,
    loadError: sessionsQuery.error || batchesQuery.error || centersQuery.error || null,
    isSuperCoach,
    /** Server view of who can take the class: { items: [{ coachId, name, free, onLeave, role, busyWith }] }. */
    replacementAvailability: {
      items: availabilityQuery.data || [],
      isLoading: availabilityQuery.isFetching,
      error: availabilityQuery.error || null,
    },
    createClassSchedule: create,
    createRecurringClassSchedules: create,
    updateClassSchedule: update,
    /** Sensitive: { confirm: true, reason } plus the comp-credit choice (S-50, default no credit). */
    cancelClassSchedule: (id, reason, grantCompCredit = false) =>
      run(() => cancelSession(id, { confirm: true, reason: needReason(reason, 'cancellation'), grantCompCredit: Boolean(grantCompCredit) }), 'Class cancelled.'),
    completeClassSchedule: (id) => run(() => completeClass(id), 'Class marked completed.'),
    checkScheduleConflictLive: (candidate, excludeId) => checkScheduleConflict(candidate, classSchedules, excludeId),
    saveScheduleDayNote: (date, note) => run(() => saveDayNote(date, note), 'Day note saved.'),
    duplicateDaySchedules: (source, target) =>
      run(async () => {
        const res = await copyDay(source, target);
        return `${res.created} class(es) copied${res.skipped ? `, ${res.skipped} skipped` : ''}.`;
      }),
    assignEmergencyCoachReplacement: (id, { replacementCoachName, reason }) => {
      const schedule = classSchedules.find((s) => s.id === id);
      const coach = data.coaches.find((c) => c.name === replacementCoachName);
      return run(() => setCoach(schedule, coach?.id, reason), 'Replacement coach assigned.');
    },
    /** Super Coach: the first coach of a class, alone or for the batch's classes of the next 8 weeks. */
    assignFirstCoach: (id, coachId, { wholeBatch = false } = {}) => {
      const schedule = classSchedules.find((s) => s.id === id);
      const scope = wholeBatch
        ? { batchId: schedule.batchId, from: schedule.date, to: addDaysIso(schedule.date, 56) }
        : { sessionIds: [schedule.id] };
      return run(async () => {
        const res = await assignCoach({ coachId, role: 'COACH_1', ...scope });
        const skipped = res.skipped ? `, ${res.skipped} skipped (past, cancelled or holiday)` : '';
        return `Coach assigned to ${res.created} class(es)${skipped}.`;
      });
    },
    /** Super Coach: puts the original coach back on the class. */
    revokeEmergencyCoachReplacement: (target, reason) =>
      run(
        () => changeAssignment(target.assignmentId, { coachId: target.originalCoachId, confirm: true, reason: needReason(reason, 'revoke') }),
        'Cover revoked: the original coach is back on the class.',
      ),
    addToast,
  };
}
