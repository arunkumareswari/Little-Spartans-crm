// Coach check-in / check-out and the coach attendance register. Contract: docs/design/modules/06_attendance.md
import { request } from './http';

/** Body: { sessionId, lat?, lng? }. Resolves { status: 'PRESENT' | 'LATE', checkInAt }. */
export const checkInToSession = (body) => request('POST', '/coach-attendance/check-in', body);
export const checkOutOfSession = (sessionId) => request('POST', '/coach-attendance/check-out', { sessionId });
/** Every assigned session in the range with its state: PRESENT, LATE, MISSED or UPCOMING. A coach gets their own rows only. */
export const coachRegister = async (from, to, coachId) =>
  (await request('GET', `/coach-attendance?from=${from}&to=${to}${coachId ? `&coachId=${coachId}` : ''}`)).items;
