// Helpers for coach ratings: the quarter label and the latest score of each coach.
import { todayLocalIso } from '../scheduling/batchAdapter';

/** "2026-12-06" -> "2026-Q4". */
export const quarterOf = (iso = todayLocalIso()) => `${iso.slice(0, 4)}-Q${Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1}`;

/** Ratings come newest first; the first of each coach is the latest. Resolves Map(coach uuid -> rating). */
export const latestByCoach = (ratings) => {
  const map = new Map();
  for (const r of ratings || []) if (!map.has(r.coach.id)) map.set(r.coach.id, r);
  return map;
};

export const formatRating = (rating) => (rating ? rating.overall.toFixed(1) : null);
