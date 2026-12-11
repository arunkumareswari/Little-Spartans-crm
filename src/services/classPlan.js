// Extra classes, class details and day notes. Contract: server/src/modules/scheduling/class-plan.routes.ts
import { idempotentPost, request } from './http';

export const getClassPlan = (from, to) => request('GET', `/class-plan?from=${from}&to=${to}`);
/** Body: { batchId, dates, startTime, endTime, title?, venue?, notes? } -> { created, skipped: [{ date, reason }] } */
export const addClasses = idempotentPost('/class-plan/sessions'); // F-11
export const copyDay = (from, to) => request('POST', '/class-plan/copy-day', { from, to });
export const saveClassDetails = (id, body) => request('PUT', `/class-plan/sessions/${id}/details`, body);
export const completeClass = (id) => request('POST', `/class-plan/sessions/${id}/complete`);
export const saveDayNote = (date, note) => request('PUT', `/class-plan/day-notes/${date}`, { note });
/** Admin, or the coach assigned to the class. Body: { highlights?, notes? }. Only once the class has started (CS-04). */
export const completeSession = (id, body = {}) => request('POST', `/class-plan/sessions/${id}/complete`, body);
