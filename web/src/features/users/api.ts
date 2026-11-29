import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';
import type { Role } from '../auth/api';

export type StaffRole = 'ADMIN' | 'SUPER_COACH' | 'COACH';
export type UserStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED';

export interface UserSummary {
  id: string;
  email: string | null;
  phoneE164: string | null;
  fullName: string;
  status: UserStatus;
  roles: Role[];
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Admin',
  SUPER_COACH: 'Super Coach',
  COACH: 'Coach',
  PARENT: 'Parent',
};

const usersKey = ['users'] as const;

export function useUsers(params: { search?: string; status?: UserStatus | ''; role?: Role | '' }) {
  return useQuery({
    queryKey: [...usersKey, params],
    queryFn: ({ signal }) => api.get<Page<UserSummary>>('/users', { limit: 100, ...params }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useInviteStaff() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; fullName: string; phone?: string | null; roles: StaffRole[] }) =>
      api.post<{ user: UserSummary; inviteUrl: string }>('/users', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: usersKey }),
  });
}

export function useResendInvite() {
  return useMutation({ mutationFn: (id: string) => api.post<{ inviteUrl: string }>(`/users/${id}/resend-invite`) });
}

export interface UserChange {
  status?: 'ACTIVE' | 'SUSPENDED';
  roles?: StaffRole[];
  resetMfa?: true;
  reason: string;
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...change }: UserChange & { id: string }) => api.patch<UserSummary>(`/users/${id}`, { confirm: true, ...change }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: usersKey }),
  });
}
