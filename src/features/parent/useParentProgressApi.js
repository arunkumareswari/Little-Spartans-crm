// One child's confirmed progress for the parent: badges and milestones, evaluations and the radar.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { childAchievements, developmentProfile, listDevelopmentDimensions } from '../../services/achievements';
import { listEvaluations } from '../../services/evaluations';
import { toParentJourney, toPublishedEvaluation } from './parentProgressAdapter';

export function useParentProgressApi(child) {
  const childId = child?.id;
  const enabled = Boolean(childId);
  const pathwayQuery = useQuery({ queryKey: ['family', 'pathway', childId], queryFn: () => childAchievements(childId), enabled });
  const evaluationsQuery = useQuery({ queryKey: ['family', 'evaluations', childId], queryFn: () => listEvaluations({ childId }), enabled });
  const profileQuery = useQuery({ queryKey: ['family', 'profile', childId], queryFn: () => developmentProfile(childId), enabled });
  const dimensionsQuery = useQuery({ queryKey: ['family', 'dimensions'], queryFn: () => listDevelopmentDimensions(true) });

  const evaluations = useMemo(() => [...(evaluationsQuery.data || [])].sort((a, b) => b.period.localeCompare(a.period)), [evaluationsQuery.data]);
  const journey = useMemo(
    () => toParentJourney({ child, pathway: pathwayQuery.data, evaluations, profile: profileQuery.data }),
    [child, pathwayQuery.data, evaluations, profileQuery.data],
  );
  return {
    journey,
    publishedEvaluations: useMemo(() => evaluations.map(toPublishedEvaluation), [evaluations]),
    /** Radar spokes: the active dimensions, keyed by id. */
    dimensions: useMemo(() => (dimensionsQuery.data || []).map((d) => ({ key: d.id, label: d.name })), [dimensionsQuery.data]),
    isLoading: pathwayQuery.isLoading || evaluationsQuery.isLoading || profileQuery.isLoading,
  };
}
