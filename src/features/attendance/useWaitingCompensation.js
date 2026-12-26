// Kids with a missed class that still needs a compensation class (one row per missed class).
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listCredits } from '../../services/compensation';

export function useWaitingCompensation() {
  const query = useQuery({ queryKey: ['compensation', 'credits'], queryFn: () => listCredits({ status: 'AVAILABLE' }) });
  const waiting = useMemo(() => (query.data || []).filter((c) => c.spendable), [query.data]);
  return { waiting, isLoading: query.isLoading, error: query.error };
}
