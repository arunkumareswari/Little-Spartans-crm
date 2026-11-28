import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';

export type Role = 'ADMIN' | 'SUPER_COACH' | 'COACH' | 'PARENT';

export interface CurrentUser {
  id: string;
  email: string | null;
  fullName: string;
  roles: Role[];
  activeRole: Role;
  permissions: string[];
  mustResetPassword: boolean;
}

export const currentUserKey = ['auth', 'me'] as const;

/** The signed-in user, or `null` when there is no valid session. */
export function useCurrentUser() {
  return useQuery<CurrentUser | null>({
    queryKey: currentUserKey,
    queryFn: async ({ signal }) => {
      try {
        return await api.get<CurrentUser>('/auth/me', undefined, signal);
      } catch (error) {
        if (error instanceof ApiError && error.isUnauthenticated) return null;
        throw error;
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string }) => api.post<{ user: CurrentUser }>('/auth/login', input),
    onSuccess: ({ user }) => queryClient.setQueryData(currentUserKey, user),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<void>('/auth/logout'),
    onSettled: () => {
      queryClient.clear();
      queryClient.setQueryData(currentUserKey, null);
    },
  });
}

export function hasPermission(user: CurrentUser | null | undefined, permission: string): boolean {
  return !!user?.permissions.includes(permission);
}
