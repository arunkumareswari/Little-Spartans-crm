// Coach leave with two-step approval. Contract: docs/design/modules/04_coaches.md (leave section)
import { idempotentPost, request } from './http';

const qs = (query) => {
  const s = Object.entries(query).filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  return s ? '?' + s : '';
};

/** A coach gets their own leaves, the Super Coach and Admin get everyone's. Query: status, coachId, from, to. */
export const listCoachLeaves = async (query = {}) => (await request('GET', '/coach-leaves' + qs(query))).items;
/** Approved leave only: who is away on which days. */
export const leaveCalendar = async (from, to) => (await request('GET', '/coach-leaves/calendar' + qs({ from, to }))).items;
/** Body: { dateFrom, dateTo, leaveType: 'FULL_DAY' | 'HALF_DAY', half?: 'MORNING' | 'EVENING', reason } */
export const requestCoachLeave = idempotentPost('/coach-leaves'); // F-11
export const resubmitCoachLeave = (id, body) => request('PATCH', `/coach-leaves/${id}`, body);
/** Super Coach. Body: { decision: 'RECOMMEND' | 'RETURN' | 'REJECT', comment? } */
export const reviewCoachLeave = (id, body) => request('POST', `/coach-leaves/${id}/review`, body);
/** Admin. Body: { decision: 'APPROVE' | 'REJECT', comment? }. Resolves { conflicts }: assignments already inside the leave. */
export const decideCoachLeave = (id, body) => request('POST', `/coach-leaves/${id}/decision`, body);
export const cancelCoachLeave = (id) => request('POST', `/coach-leaves/${id}/cancel`);
