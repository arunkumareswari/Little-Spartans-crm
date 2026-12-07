// API data in the shapes the parent portal's Programs & Achievements screen reads.
import { periodLabel } from '../coach/useChildEvaluationsApi';

const longDay = (value) => (value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');
const shortDay = (value) => (value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' }) : '');

/** Whole years between the date of birth and today. */
export const ageInYears = (dobIso, todayIso) => {
  const [y, m, d] = dobIso.split('-').map(Number);
  const [ty, tm, td] = todayIso.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
};

/** A child from GET /family/children, in the portal's child shape. The first active enrolment names the program. */
export const toPortalChild = (c, todayIso) => {
  const e = c.enrolments[0];
  return {
    id: c.id, rollNo: c.code, code: c.code, name: c.name, age: ageInYears(c.dob, todayIso), dob: c.dob,
    program: e?.programName || '', batch: e?.batchName || '', batchName: e?.batchName || '', center: e?.centerName || '', locationName: e?.centerName || '',
    status: e ? 'Active' : 'Not enrolled', enrolments: c.enrolments,
  };
};

/** One badge of the pathway, in the badge shape the trail, grids and the details popup read. */
const toBadge = (b) => ({
  id: b.id, badgeId: b.id, name: b.name, category: b.category, description: b.description || '', iconType: b.iconType,
  status: b.state === 'COMPLETED' ? 'completed' : b.state === 'LOCKED' ? 'locked' : 'in_progress',
  progress: b.progressPct, completedDate: longDay(b.completedAt), completedDateShort: shortDay(b.completedAt), date: longDay(b.completedAt),
  whatChildDid: b.confirmation?.demonstrated || [], coachName: b.confirmation?.coachName, verified: Boolean(b.confirmation),
  verifiedBy: b.confirmation?.verifiedByName || '', verifiedDate: longDay(b.completedAt),
});

/** Scores of one observation keyed by dimension id. */
const scoresOf = (o) => Object.fromEntries((o?.scores || []).map((s) => [s.dimensionId, s.score]));

/**
 * The child's journey as the screen reads it, built only from what the Super Coach confirmed.
 * Certificates have no backend yet, so the list is empty.
 */
export function toParentJourney({ child, pathway, evaluations, profile }) {
  const badges = (pathway?.badges || []).map(toBadge);
  const latestEval = evaluations[0] || null;
  const latestObs = profile?.latest || null;
  return {
    childId: child?.id, name: child?.name, program: child?.program, batch: child?.batch, center: child?.center,
    coachName: latestObs?.coach.name || latestEval?.coach.name || '',
    pathwayBadges: badges,
    earnedBadges: badges.filter((b) => b.status === 'completed'),
    milestones: (pathway?.milestones || []).filter((m) => m.achieved).map((m) => ({
      id: m.id, title: m.title, description: m.description || '', iconType: m.iconType === 'trophy' || m.iconType === 'star' ? m.iconType : 'flag',
      achievedDate: longDay(m.achievedAt), coach: m.confirmation?.coachName || '', verifiedBy: m.confirmation?.verifiedByName || '',
    })),
    certificates: [],
    overallProgress: pathway?.overallPct ?? 0,
    developmentProfile: latestObs
      ? {
          dimensions: scoresOf(latestObs), previousDimensions: scoresOf(profile.previous), assessmentDate: longDay(latestObs.assessedOn),
          keyObservations: latestObs.keyObservations, coachNotes: latestObs.coachNotes || '', coachName: latestObs.coach.name,
        }
      : null,
  };
}

/** A confirmed evaluation as a card of the "Published Evaluation History". */
export const toPublishedEvaluation = (e) => ({
  id: e.id, quarterLabel: `Quarter ${e.period.split('-Q')[1]} Evaluation`, periodLabel: periodLabel(e.period).replace(/^Quarter \d \((.*)\)$/, '$1'),
  program: e.batch.programName, approvedOn: longDay(e.reviewedAt), remark: e.coachObservation || e.strengths || '',
  coachName: e.coach.name, reviewerName: e.reviewedByName || '', overall: e.overall,
  scores: e.scores.map((s) => ({ name: s.skillName, rating: s.finalRating })),
});
