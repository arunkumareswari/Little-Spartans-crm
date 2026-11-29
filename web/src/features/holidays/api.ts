import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';

export type HolidayScope = 'GLOBAL' | 'CENTER' | 'BATCH';
export type HolidayReason = 'PUBLIC' | 'RAIN' | 'OTHER';

export interface Holiday {
  id: string;
  scope: HolidayScope;
  dateFrom: string;
  dateTo: string;
  reason: HolidayReason;
  note: string | null;
  center: { id: string; name: string } | null;
  batch: { id: string; name: string } | null;
}

export interface HolidayInput {
  scope: HolidayScope;
  centerId?: string | null;
  batchId?: string | null;
  dateFrom: string;
  dateTo: string;
  reason: HolidayReason;
  note?: string | null;
}

export interface HolidayImpact {
  affectedSessions: number;
  byCenter: { centerId: string; centerName: string; count: number }[];
}

export const REASON_LABEL: Record<HolidayReason, string> = { PUBLIC: 'Public holiday', RAIN: 'Rain', OTHER: 'Other' };

export function useHolidays(range: { from: string; to: string }) {
  return useQuery({
    queryKey: ['holidays', range],
    queryFn: ({ signal }) => api.get<{ items: Holiday[] }>('/holidays', range, signal),
  });
}

/** Step 1 of declaring: how many sessions would be marked? Nothing is saved. */
export function useHolidayImpact() {
  return useMutation({ mutationFn: (input: HolidayInput) => api.post<HolidayImpact & { dryRun: true }>('/holidays', { ...input, dryRun: true }) });
}

export function useDeclareHoliday() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: HolidayInput) => api.post<{ holiday: Holiday; affectedSessions: number }>('/holidays', input),
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['holidays'] }), queryClient.invalidateQueries({ queryKey: ['sessions'] })]),
  });
}

export function useRemoveHoliday() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => api.delete(`/holidays/${id}`, { confirm: true, reason }),
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['holidays'] }), queryClient.invalidateQueries({ queryKey: ['sessions'] })]),
  });
}
