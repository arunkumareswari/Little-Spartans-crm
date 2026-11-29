import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { currentUserKey } from '../auth/api';

export type LegalType = 'TERMS' | 'PRIVACY_NOTICE' | 'PARENT_DOS_DONTS' | 'COACH_CODE';

export interface LegalDocument {
  id: string;
  type: LegalType;
  version: string;
  contentMd: string;
  requiresAcceptance: boolean;
  publishedAt: string | null;
}

export const LEGAL_LABEL: Record<LegalType, string> = {
  TERMS: 'Terms & Conditions',
  PRIVACY_NOTICE: 'Privacy Notice',
  PARENT_DOS_DONTS: 'Parent Do’s & Don’ts',
  COACH_CODE: 'Coach Code of Conduct',
};

export function usePendingDocuments(enabled: boolean) {
  return useQuery({
    queryKey: ['legal', 'pending'],
    queryFn: () => api.get<{ items: LegalDocument[] }>('/legal-documents/pending'),
    enabled,
    staleTime: 0,
  });
}

export function useAcceptDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<void>(`/legal-documents/${id}/accept`, { scrolledToEnd: true }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['legal', 'pending'] });
      await queryClient.invalidateQueries({ queryKey: currentUserKey });
    },
  });
}

export function useLegalList() {
  return useQuery({ queryKey: ['legal', 'all'], queryFn: () => api.get<{ items: LegalDocument[] }>('/legal-documents') });
}

export function usePublishDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { type: LegalType; version: string; contentMd: string }) =>
      api.post<LegalDocument>('/legal-documents', { ...input, requiresAcceptance: true }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['legal'] }),
  });
}
