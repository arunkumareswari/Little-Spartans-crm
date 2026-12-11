// Classes this coach is covering for another coach (the server returns only swaps they were part of).
import { useQuery } from '@tanstack/react-query';
import { listReplacements } from '../../services/assignments';

export function useCoachCoverApi(coachId) {
  const query = useQuery({ queryKey: ['sessions', 'replacements'], queryFn: listReplacements, enabled: Boolean(coachId) });
  return (query.data || []).filter((r) => r.status === 'ACTIVE' && r.replacementCoach.id === coachId);
}
