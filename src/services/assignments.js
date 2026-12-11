// Coach assignments (read side for the admin). Contract: docs/design/modules/01_batches_sessions.md, addendum "Coach assignments".
import { request } from './http';

/** Coverage per batch and workload per coach for upcoming sessions between two dates (yyyy-mm-dd, at most 62 days). */
export const getAssignmentSummary = (from, to) => request('GET', `/coach-assignments/summary?from=${from}&to=${to}`);

// ---- write side (Super Coach only, BR-23) ----
/** Who is free, busy or on leave for one session. */
export const getAvailability = async (sessionId) => (await request('GET', `/coach-assignments/availability?sessionId=${sessionId}`)).items;
/** Body: { coachId, role, sessionIds } or { coachId, role, batchId, from, to, weekdays? } -> { created, alreadyAssigned, skipped } */
export const assignCoach = (body) => request('POST', '/coach-assignments', body);
/** Body: { confirm: true, reason, coachId?, role? } */
export const changeAssignment = (id, body) => request('PATCH', `/coach-assignments/${id}`, body);
/** Body: { confirm: true, reason } */
export const removeAssignment = (id, body) => request('DELETE', `/coach-assignments/${id}`, body);

/** The signed-in coach's own sessions between two dates (a coach only ever sees their own). */
/** Coach swaps, newest first (a coach gets only the ones they were part of). */
export const listReplacements = async () => (await request('GET', '/coach-assignments/replacements')).items;

export const listMyAssignments = async (from, to) => (await request('GET', `/coach-assignments?from=${from}&to=${to}`)).items;
