// One child's badges and milestones, their submissions, and the coach's actions on them.
import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { childAchievements, listAchievements, setBadgeProgress, submitAchievement } from '../../services/achievements';
import { toSubmission } from './achievementAdapter';

export function useChildAchievementsApi(childId) {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const pathwayQuery = useQuery({ queryKey: ['achievements', 'pathway', childId], queryFn: () => childAchievements(childId), enabled: Boolean(childId) });
  const listQuery = useQuery({ queryKey: ['achievements', 'list', childId], queryFn: () => listAchievements({ childId }), enabled: Boolean(childId) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['achievements'] });
  const progressMutation = useMutation({ mutationFn: (body) => setBadgeProgress(childId, body), onSuccess: refresh });
  const submitMutation = useMutation({ mutationFn: (body) => submitAchievement({ childId, ...body }), onSuccess: refresh });

  /** Body: { batchId, badgeId, progressPct }. */
  const setProgress = useCallback(async (body) => {
    try {
      await progressMutation.mutateAsync(body);
      addToast(`Progress set to ${body.progressPct}%.`, 'info');
      return true;
    } catch (err) {
      addToast(err.message || 'Could not save the progress.', 'error');
      return false;
    }
  }, [progressMutation, addToast]);

  /** Body: { kind, batchId, itemId, sessionDate, evidenceNotes, demonstrated }. */
  const submit = useCallback(async (body) => {
    try {
      await submitMutation.mutateAsync(body);
      addToast('Submitted to the Super Coach for verification.', 'success');
      return true;
    } catch (err) {
      addToast(err.message || 'Could not submit.', 'error');
      return false;
    }
  }, [submitMutation, addToast]);

  const submissions = useMemo(() => (listQuery.data || []).map(toSubmission), [listQuery.data]);
  return { pathway: pathwayQuery.data || null, submissions, isLoading: pathwayQuery.isLoading, setProgress, submit };
}
