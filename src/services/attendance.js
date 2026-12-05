// Student attendance per session. Contract: docs/design/modules/06_attendance.md
import { request } from './http';

/** Who is expected at a session, with each kid's mark and whether the caller may mark now. */
export const getSessionRoster = (sessionId) => request('GET', `/sessions/${sessionId}/roster`);
/** Body: { sessionId, entries: [{ childId, status: 'PRESENT' | 'ABSENT' }], reason? } (reason: Admin changing an existing mark) */
export const markAttendance = (body) => request('PUT', '/attendance/batch', body);
/** Marks for reports. Query: sessionId, childId, centerId, from, to, status. */
export const listAttendance = async (query = {}) => {
  const qs = Object.entries(query).filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  return (await request('GET', '/attendance' + (qs ? '?' + qs : ''))).items;
};
/** Overview counts per centre, class and day for sessions up to today. Query: from, to, centerId (Admin and Super Coach). */
export const attendanceSummary = ({ from, to, centerId }) => request('GET', '/attendance/summary?from=' + from + '&to=' + to + (centerId ? '&centerId=' + centerId : ''));
/** Admin. Body: { attendanceIds, decision: 'APPROVE' | 'REJECT', note?, confirm: true } */
export const reviewAttendance = (body) => request('POST', '/attendance/review', body);
