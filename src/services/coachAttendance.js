// Coach check-in / check-out and the coach attendance register. Contract: docs/design/modules/06_attendance.md
import { request } from './http';

/** Body: { sessionId, lat?, lng?, photo? (JPEG/PNG data URL, up to 2 MB), exceptionReason? (why there is no photo) }. Resolves { status: 'PRESENT' | 'LATE', checkInAt }. */
export const checkInToSession = (body) => request('POST', '/coach-attendance/check-in', body);
export const checkOutOfSession = (sessionId, proof = {}) => request('POST', '/coach-attendance/check-out', { sessionId, ...proof });
/** URL of a stored photo (kind: 'check-in' or 'check-out'); the browser sends the session cookie with it. */
export const coachPhotoUrl = (sessionId, coachId, kind) => `/api/v1/coach-attendance/${sessionId}/${coachId}/photo/${kind}`;
/** Every assigned session in the range with its state: PRESENT, LATE, MISSED or UPCOMING. A coach gets their own rows only. */
export const coachRegister = async (from, to, coachId) =>
  (await request('GET', `/coach-attendance?from=${from}&to=${to}${coachId ? `&coachId=${coachId}` : ''}`)).items;
