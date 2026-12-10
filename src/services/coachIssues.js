// Faculty issues (CI-01..CI-05). Contract: server/src/modules/coach-issues/coach-issue.routes.ts
import { idempotentPost, request } from './http';

/** Admin and Super Coach. Query: status ('OPEN' | 'RESOLVED'), coachId. Newest first. */
export const listCoachIssues = async ({ status, coachId } = {}) => {
  const q = [status && `status=${status}`, coachId && `coachId=${coachId}`].filter(Boolean).join('&');
  return (await request('GET', `/coach-issues${q ? `?${q}` : ''}`)).items;
};
/** Super Coach. Body: { coachId, centerId?, type, priority, description }. */
export const reportCoachIssue = idempotentPost('/coach-issues'); // F-11
/** Admin. Body: { note }. */
export const resolveCoachIssue = (id, body) => request('POST', `/coach-issues/${id}/resolve`, body);
