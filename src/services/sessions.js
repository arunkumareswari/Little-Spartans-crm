// Class sessions (the generated timetable) and who coaches them. Contract: docs/design/modules/01_batches_sessions.md
import { request } from './http';

/** Sessions between two dates (yyyy-mm-dd, at most 62 days apart), earliest first. */
export const listSessions = async (from, to, { batchId } = {}) =>
  (await request('GET', `/sessions?from=${from}&to=${to}${batchId ? `&batchId=${batchId}` : ''}`)).items;
export const getSession = (id) => request('GET', `/sessions/${id}`);
/** Body: { confirm: true, reason, grantCompCredit? } */
export const cancelSession = (id, body) => request('POST', `/sessions/${id}/cancel`, body);
/** Body: { confirm: true, reason, date, startTime, endTime? } -> { from, to } */
export const rescheduleSession = (id, body) => request('POST', `/sessions/${id}/reschedule`, body);
/** Live coach assignments for the same window (admin can read, a Super Coach writes). */
export const listAssignments = async (from, to) => (await request('GET', `/coach-assignments?from=${from}&to=${to}`)).items;
/** Classes waiting for a replacement because their coach is on approved leave: [{ sessionId, sessionDate, coach: { id, name } }]. */
export const listLeaveGaps = async (from, to) => (await request('GET', `/coach-assignments/leave-gaps?from=${from}&to=${to}`)).items;
