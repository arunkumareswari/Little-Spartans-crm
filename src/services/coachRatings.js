// Coach rating (COACH-03). Contract: server/src/modules/coach-ratings/coach-rating.routes.ts
import { request } from './http';

const qs = (query) => {
  const s = Object.entries(query).filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  return s ? '?' + s : '';
};

/** Admin and Super Coach get everyone's; a coach gets their own. Query: coachId, period ("2026-Q4"). Newest first. */
export const listCoachRatings = async (query = {}) => (await request('GET', '/coach-ratings' + qs(query))).items;
/** Super Coach. Body: { coachId, period, overall (1 to 5, half steps), note? }. Entering the same quarter again changes it. */
export const rateCoach = (body) => request('POST', '/coach-ratings', body);
