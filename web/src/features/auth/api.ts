import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';

export type Role = 'ADMIN' | 'SUPER_COACH' | 'COACH' | 'PARENT';
export type AccessGate = 'MFA_SETUP_REQUIRED' | 'TERMS_PENDING';

export interface CurrentUser {
  id: string;
  email: string | null;
  phoneE164: string | null;
  fullName: string;
  roles: Role[];
  activeRole: Role;
  permissions: string[];
  mfaEnabled: boolean;
  /** Steps the user must finish before using the app (server-enforced). */
  gates: AccessGate[];
}

type SignedIn = { status: 'AUTHENTICATED'; user: CurrentUser };
export type LoginResponse = SignedIn | { status: 'MFA_REQUIRED' };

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

/** Stores the signed-in user in the cache so guards update immediately. */
function useSignedIn() {
  const queryClient = useQueryClient();
  return (response: LoginResponse) => {
    if (response.status === 'AUTHENTICATED') queryClient.setQueryData(currentUserKey, response.user);
  };
}

export function useLogin() {
  const onSuccess = useSignedIn();
  return useMutation({
    mutationFn: (input: { email: string; password: string }) => api.post<LoginResponse>('/auth/login', input),
    onSuccess,
  });
}

export function useMfaVerify() {
  const onSuccess = useSignedIn();
  return useMutation({ mutationFn: (code: string) => api.post<SignedIn>('/auth/mfa/verify', { code }), onSuccess });
}

export function useOtpRequest() {
  return useMutation({ mutationFn: (phone: string) => api.post<{ message: string }>('/auth/otp/request', { phone }) });
}

export function useOtpVerify() {
  const onSuccess = useSignedIn();
  return useMutation({
    mutationFn: (input: { phone: string; code: string }) => api.post<SignedIn>('/auth/otp/verify', input),
    onSuccess,
  });
}

export function useMfaSetup() {
  return useMutation({ mutationFn: () => api.post<{ secret: string; otpauthUri: string }>('/auth/mfa/setup') });
}

export function useMfaEnable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => api.post<void>('/auth/mfa/enable', { code }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: currentUserKey }),
  });
}

export function useInviteInspect(token: string | null) {
  return useQuery({
    queryKey: ['auth', 'invite', token],
    queryFn: () => api.post<{ fullName: string; email: string | null }>('/auth/invite/inspect', { token }),
    enabled: !!token,
    retry: false,
  });
}

export function useInviteAccept() {
  return useMutation({ mutationFn: (input: { token: string; password: string }) => api.post<void>('/auth/invite/accept', input) });
}

export function useForgotPassword() {
  return useMutation({ mutationFn: (email: string) => api.post<{ message: string }>('/auth/password/forgot', { email }) });
}

export function useResetPassword() {
  return useMutation({ mutationFn: (input: { token: string; password: string }) => api.post<void>('/auth/password/reset', input) });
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

/** Reads `#token=…` from the URL once and removes it from the address bar and history. */
export function takeTokenFromHash(): string | null {
  const match = /(?:^#|&)token=([^&]+)/.exec(window.location.hash);
  if (!match) return null;
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return decodeURIComponent(match[1]!);
}
