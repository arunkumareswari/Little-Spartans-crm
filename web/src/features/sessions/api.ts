import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';

export type SessionStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'RESCHEDULED' | 'HOLIDAY';

export interface SessionLink {
  id: string;
  sessionDate: string;
  startAt: string;
  endAt: string;
  status: SessionStatus;
}

export interface ClassSession {
  id: string;
  batchId: string;
  origin: 'REGULAR' | 'RESCHEDULE';
  sessionDate: string;
  startAt: string;
  endAt: string;
  status: SessionStatus;
  cancelReason: string | null;
  compCreditGranted: boolean;
  batch: { id: string; name: string };
  center: { id: string; name: string };
  program: { id: string; name: string };
  holiday: { id: string; reason: 'PUBLIC' | 'RAIN' | 'OTHER'; note: string | null } | null;
  rescheduledTo?: SessionLink | null;
  rescheduledFrom?: SessionLink | null;
}

export function useSessions(range: { from: string; to: string }, filters: { centerId?: string } = {}) {
  return useQuery({
    queryKey: ['sessions', range, filters],
    queryFn: ({ signal }) => api.get<{ items: ClassSession[] }>('/sessions', { ...range, ...filters }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useSessionDetail(id: string | null) {
  return useQuery({
    queryKey: ['sessions', 'detail', id],
    queryFn: ({ signal }) => api.get<ClassSession>(`/sessions/${id}`, undefined, signal),
    enabled: !!id,
  });
}

function useRefreshSessions() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['sessions'] });
}

export function useCancelSession() {
  const refresh = useRefreshSessions();
  return useMutation({
    mutationFn: ({ id, reason, grantCompCredit }: { id: string; reason: string; grantCompCredit: boolean }) =>
      api.post<ClassSession>(`/sessions/${id}/cancel`, { confirm: true, reason, grantCompCredit }),
    onSuccess: refresh,
  });
}

export function useRescheduleSession() {
  const refresh = useRefreshSessions();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; reason: string; date: string; startTime: string; endTime?: string }) =>
      api.post<{ from: ClassSession; to: ClassSession }>(`/sessions/${id}/reschedule`, { confirm: true, ...body }),
    onSuccess: refresh,
  });
}
