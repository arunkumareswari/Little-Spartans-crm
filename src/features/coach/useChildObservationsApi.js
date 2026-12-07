// One child's development observation (the radar): the lists to fill it from, the confirmed profile, and the submit.
import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { developmentProfile, listDevelopmentDimensions, listObservationPoints, listObservations, submitObservation } from '../../services/achievements';

/** Shown on a slider until the child has a confirmed observation to start from. */
export const DEFAULT_SCORE = 75;

export function useChildObservationsApi(childId) {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const dimensionsQuery = useQuery({ queryKey: ['observations', 'dimensions'], queryFn: () => listDevelopmentDimensions() });
  const pointsQuery = useQuery({ queryKey: ['observations', 'points'], queryFn: () => listObservationPoints() });
  const profileQuery = useQuery({ queryKey: ['observations', 'profile', childId], queryFn: () => developmentProfile(childId), enabled: Boolean(childId) });
  const openQuery = useQuery({ queryKey: ['observations', 'open', childId], queryFn: () => listObservations({ childId, status: 'SUBMITTED' }), enabled: Boolean(childId) });
  const submitMutation = useMutation({ mutationFn: (body) => submitObservation({ childId, ...body }), onSuccess: () => qc.invalidateQueries({ queryKey: ['observations'] }) });

  /** The latest confirmed scores by dimension id, so the coach starts from where the child was. */
  const startingScores = useMemo(() => {
    const latest = profileQuery.data?.latest;
    return Object.fromEntries((dimensionsQuery.data || []).map((d) => [d.id, latest?.scores.find((s) => s.dimensionId === d.id)?.score ?? DEFAULT_SCORE]));
  }, [profileQuery.data, dimensionsQuery.data]);

  /** Body: { batchId, scores: [{ dimensionId, score }], keyObservations, coachNotes }. */
  const submit = useCallback(async (body) => {
    try {
      await submitMutation.mutateAsync(body);
      addToast('Observation sent to the Super Coach for approval.', 'success');
      return true;
    } catch (err) {
      addToast(err.message || 'Could not submit the observation.', 'error');
      return false;
    }
  }, [submitMutation, addToast]);

  return {
    dimensions: dimensionsQuery.data || [],
    points: pointsQuery.data || [],
    profileKey: profileQuery.dataUpdatedAt,
    startingScores,
    hasOpen: (openQuery.data || []).length > 0,
    submit,
  };
}
