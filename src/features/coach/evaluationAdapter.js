// Evaluations from the API in the shape the review screen reads (one row per child per quarter).
import { periodLabel, UI_STATUS } from './useChildEvaluationsApi';

/** "2026-Q1" -> "2025-Q4". */
export function previousPeriod(period) {
  const [year, q] = period.split('-Q').map(Number);
  return q === 1 ? `${year - 1}-Q4` : `${year}-Q${q - 1}`;
}

const stamp = (value) =>
  value ? new Date(value).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }) : '';

/** Drafts stay with the coach; the Super Coach and Admin see what was handed in. */
export function toReviewRows(items) {
  const confirmed = new Map(items.filter((e) => e.status === 'CONFIRMED').map((e) => [`${e.child.id}|${e.period}`, e]));
  return items
    .filter((e) => e.status !== 'DRAFT')
    .map((e) => {
      const prev = confirmed.get(`${e.child.id}|${previousPeriod(e.period)}`) || null;
      const prevBySkill = new Map((prev?.scores || []).map((s) => [s.skillId, s.finalRating]));
      const skillList = e.scores.map((s) => {
        const before = prevBySkill.get(s.skillId) ?? null;
        const now = s.finalRating ?? s.coachRating;
        return {
          skillId: s.skillId, name: s.skillName, coachRating: s.coachRating, finalRating: s.finalRating, notes: s.notes,
          previousRating: before, progress: before && now ? `${now >= before ? '↑ +' : '↓ '}${Math.round(((now - before) / before) * 100)}%` : '–',
        };
      });
      const given = skillList.map((s) => s.finalRating ?? s.coachRating).filter(Boolean);
      return {
        id: e.id, apiStatus: e.status, status: UI_STATUS[e.status], period: e.period, cycle: periodLabel(e.period),
        studentId: e.child.code, studentName: e.child.name, coachName: e.coach.name,
        location: e.batch.centerName, program: e.batch.programName, batch: e.batch.name, category: e.batch.programName,
        overallRating: e.overall ?? (given.length ? (given.reduce((a, b) => a + b, 0) / given.length).toFixed(1) : '–'),
        previousOverall: prev?.overall ?? null,
        submittedAt: stamp(e.submittedAt), superCoachNotes: e.reviewNote || '', coachObservation: e.coachObservation || '',
        strengths: e.strengths || '', improvementAreas: e.improvementAreas || '', nextSessionFocus: e.nextSessionFocus || '',
        skillList,
      };
    });
}
