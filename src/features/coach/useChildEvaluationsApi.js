// The coach's quarterly evaluations: the skills on the form, their own evaluations, save draft and submit.
import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { listEvaluationSkills, listEvaluations, saveEvaluation } from '../../services/evaluations';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-Q4" -> "Quarter 4 (Oct – Dec 2026)". */
export function periodLabel(period) {
  const [year, q] = period.split('-Q');
  const first = (Number(q) - 1) * 3;
  return `Quarter ${q} (${MONTHS[first]} – ${MONTHS[first + 2]} ${year})`;
}

/** The current quarter first, then the three before it (a future quarter cannot be evaluated). */
export function recentPeriods(todayIso, count = 4) {
  let year = Number(todayIso.slice(0, 4));
  let q = Math.floor((Number(todayIso.slice(5, 7)) - 1) / 3) + 1;
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push(`${year}-Q${q}`);
    q -= 1;
    if (q === 0) { q = 4; year -= 1; }
  }
  return out;
}

/** Server status to the words the screen uses. */
export const UI_STATUS = { DRAFT: 'Draft', SUBMITTED: 'Pending', CONFIRMED: 'Approved', RETURNED: 'Returned' };

/** Skills + the signed-in coach's evaluations (every quarter), and the save / submit action. */
export function useChildEvaluationsApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const skillsQuery = useQuery({ queryKey: ['evaluations', 'skills'], queryFn: () => listEvaluationSkills(true) });
  const evaluationsQuery = useQuery({ queryKey: ['evaluations', 'mine'], queryFn: () => listEvaluations() });

  const mutation = useMutation({ mutationFn: saveEvaluation, onSuccess: () => qc.invalidateQueries({ queryKey: ['evaluations'] }) });

  /** Resolves true when saved. `ratings` and `notes` are keyed by skill id. */
  const save = useCallback(async ({ childId, batchId, period, ratings, notes, texts, submit }) => {
    try {
      await mutation.mutateAsync({
        childId, batchId, period, submit,
        scores: (skillsQuery.data || []).map((s) => ({ skillId: s.id, ...(ratings[s.id] ? { rating: ratings[s.id] } : {}), ...(notes[s.id]?.trim() ? { notes: notes[s.id].trim() } : {}) })),
        ...texts,
      });
      addToast(submit ? 'Evaluation submitted to the Super Coach for review.' : 'Draft saved.', 'success');
      return true;
    } catch (err) {
      addToast(err.message || 'Could not save the evaluation.', 'error');
      return false;
    }
  }, [mutation, skillsQuery.data, addToast]);

  return useMemo(
    () => ({ skills: skillsQuery.data || [], evaluations: evaluationsQuery.data || [], isLoading: skillsQuery.isLoading || evaluationsQuery.isLoading, isSaving: mutation.isPending, save }),
    [skillsQuery.data, skillsQuery.isLoading, evaluationsQuery.data, evaluationsQuery.isLoading, mutation.isPending, save],
  );
}
