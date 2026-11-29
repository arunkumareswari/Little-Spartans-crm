import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';

export type BatchStatus = 'ACTIVE' | 'PAUSED' | 'CLOSED';

export interface Batch {
  id: string;
  programId: string;
  centerId: string;
  name: string;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  capacity: number;
  validFrom: string;
  validTo: string | null;
  status: BatchStatus;
  center: { id: string; name: string };
  program: { id: string; name: string; minAgeMonths: number; maxAgeMonths: number };
  upcomingSessions: number;
}

export interface BatchInput {
  programId: string;
  centerId: string;
  name?: string;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  capacity: number;
  validFrom: string;
  validTo: string | null;
}

export const batchesKey = ['batches'] as const;

export function useBatches(params: { centerId?: string; status?: BatchStatus }) {
  return useQuery({
    queryKey: [...batchesKey, params],
    queryFn: ({ signal }) => api.get<Page<Batch>>('/batches', { limit: 100, ...params }, signal),
    placeholderData: keepPreviousData,
  });
}

/** Batch changes also change sessions, so both caches are refreshed. */
function useRefreshSchedule() {
  const queryClient = useQueryClient();
  return () => Promise.all([queryClient.invalidateQueries({ queryKey: batchesKey }), queryClient.invalidateQueries({ queryKey: ['sessions'] })]);
}

export function useCreateBatch() {
  const refresh = useRefreshSchedule();
  return useMutation({
    mutationFn: (input: BatchInput) => api.post<{ batch: Batch; generatedSessions: number }>('/batches', input),
    onSuccess: refresh,
  });
}

export function useUpdateBatch() {
  const refresh = useRefreshSchedule();
  return useMutation({
    mutationFn: ({ id, ...changes }: Partial<BatchInput> & { id: string; reason: string }) =>
      api.patch<{ batch: Batch; removedSessions: number; addedSessions: number }>(`/batches/${id}`, { confirm: true, ...changes }),
    onSuccess: refresh,
  });
}

export function useCloseBatch() {
  const refresh = useRefreshSchedule();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => api.post<Batch>(`/batches/${id}/close`, { confirm: true, reason }),
    onSuccess: refresh,
  });
}
