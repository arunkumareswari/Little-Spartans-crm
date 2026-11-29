import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';

export type VenueType = 'INDOOR' | 'OUTDOOR' | 'MIXED';

export interface Center {
  id: string;
  name: string;
  address: string;
  geoLat: number | null;
  geoLng: number | null;
  venueType: VenueType;
  spaceDetails: string | null;
  venueManagerName: string | null;
  venueManagerPhone: string | null;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface CenterInput {
  name: string;
  address: string;
  venueType: VenueType;
  spaceDetails?: string | null;
  venueManagerName?: string | null;
  venueManagerPhone?: string | null;
}

const centersKey = ['centers'] as const;

export function useCenters(params: { search?: string; page?: number } = {}) {
  return useQuery({
    queryKey: [...centersKey, params],
    queryFn: ({ signal }) => api.get<Page<Center>>('/centers', { limit: 100, ...params }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useCreateCenter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CenterInput) => api.post<Center>('/centers', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: centersKey }),
  });
}

export function useUpdateCenter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: Partial<CenterInput> & { id: string }) => api.patch<Center>(`/centers/${id}`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: centersKey }),
  });
}

/** Close a branch (deactivate) or reopen it. History stays; the server refuses while open batches run there. */
export function useSetCenterActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, active, reason }: { id: string; active: boolean; reason: string }) =>
      api.post<Center>(`/centers/${id}/${active ? 'activate' : 'deactivate'}`, { confirm: true, reason }),
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: centersKey }), queryClient.invalidateQueries({ queryKey: ['batches'] })]),
  });
}
