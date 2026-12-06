// Quarterly child evaluations and the skills they ask about. Contract: docs/design/modules/08_child_progress.md
import { request } from './http';

/** Skills on the form. The Super Coach edits the list; a coach reads the active ones. */
export const listEvaluationSkills = async (activeOnly = true) => (await request('GET', `/evaluation-skills${activeOnly ? '?activeOnly=true' : ''}`)).items;
export const createEvaluationSkill = (body) => request('POST', '/evaluation-skills', body);
export const updateEvaluationSkill = (id, body) => request('PATCH', `/evaluation-skills/${id}`, body);

const query = (params) => {
  const q = Object.entries(params).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return q ? `?${q}` : '';
};
/** Params: period ("2026-Q4"), batchId, childId, coachId, status. A coach gets their own only. */
export const listEvaluations = async (params = {}) => (await request('GET', `/evaluations${query(params)}`)).items;
/** Super Coach queue: submitted, waiting for a decision. */
export const pendingEvaluations = async () => (await request('GET', '/evaluations/pending')).items;

/** Body: { childId, batchId, period, scores: [{ skillId, rating?, notes? }], strengths?, improvementAreas?, nextSessionFocus?, coachObservation?, submit }. */
export const saveEvaluation = (body) => request('PUT', '/evaluations', body);
/** Body: { decision: 'CONFIRM' | 'RETURN', note?, ratings?: [{ skillId, rating }] }. */
export const decideEvaluation = (id, body) => request('POST', `/evaluations/${id}/decide`, body);
export const myEvaluationPerformance = (period) => request('GET', `/evaluations/my-performance${query({ period })}`);
