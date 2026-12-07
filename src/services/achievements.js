// Badges, milestones and the achievements a coach submits for the Super Coach to verify. Contract: docs/design/modules/08_child_progress.md (slice 2)
import { request } from './http';

const query = (params) => {
  const q = Object.entries(params).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return q ? `?${q}` : '';
};

export const listBadges = async (params = {}) => (await request('GET', `/badges${query(params)}`)).items;
export const createBadge = (body) => request('POST', '/badges', body);
export const updateBadge = (id, body) => request('PATCH', `/badges/${id}`, body);
export const listMilestones = async (params = {}) => (await request('GET', `/milestones${query(params)}`)).items;
export const createMilestone = (body) => request('POST', '/milestones', body);
export const updateMilestone = (id, body) => request('PATCH', `/milestones/${id}`, body);

/** The child's pathway: badges (LOCKED / IN_PROGRESS / READY_FOR_ASSESSMENT / COMPLETED, progressPct) and milestones (achieved, pending). */
export const childAchievements = (childId) => request('GET', `/children/${childId}/achievements`);
/** Body: { batchId, badgeId, progressPct } (0 to 100 in steps of 5). */
export const setBadgeProgress = (childId, body) => request('PUT', `/children/${childId}/badge-progress`, body);

/** Params: status, childId, kind. A coach gets their own submissions only. */
export const listAchievements = async (params = {}) => (await request('GET', `/achievements${query(params)}`)).items;
/** Body: { kind: 'BADGE' | 'MILESTONE', childId, batchId, itemId, sessionDate, evidenceNotes?, demonstrated? }. */
export const submitAchievement = (body) => request('POST', '/achievements', body);
/** Body: { decision: 'CONFIRM' | 'RETURN' | 'REJECT', note? }. */
export const decideAchievement = (id, body) => request('POST', `/achievements/${id}/decide`, body);

// ---- Development observations (the radar) ----
export const listDevelopmentDimensions = async (activeOnly = true) => (await request('GET', `/development-dimensions${activeOnly ? '?activeOnly=true' : ''}`)).items;
export const listObservationPoints = async (activeOnly = true) => (await request('GET', `/observation-points${activeOnly ? '?activeOnly=true' : ''}`)).items;
/** The latest confirmed observation of the child and the one before it. */
export const developmentProfile = (childId) => request('GET', `/children/${childId}/development-profile`);
/** Params: status, childId. A coach gets their own. */
export const listObservations = async (params = {}) => (await request('GET', `/observations${query(params)}`)).items;
/** Body: { childId, batchId, scores: [{ dimensionId, score }], keyObservations?, coachNotes? }. */
export const submitObservation = (body) => request('POST', '/observations', body);
/** Body: { decision: 'CONFIRM' | 'RETURN' | 'REJECT', note? }. */
export const decideObservation = (id, body) => request('POST', `/observations/${id}/decide`, body);
