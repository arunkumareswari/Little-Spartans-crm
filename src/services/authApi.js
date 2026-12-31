// Auth API client. Contract: docs/design/02_LLD.md section 2.1 (server/src/modules/identity/auth.routes.ts).
import { request } from './http';

const ROLE_TO_PORTAL = {
  ADMIN: 'admin',
  SUPER_COACH: 'super_coach',
  COACH: 'coach',
  PARENT: 'parent',
};

/** API user -> the account shape the existing UI (CrmContext.currentUser) expects. */
export function toUiAccount(user) {
  const rawRole = (user.activeRole || user.role || '').toUpperCase();
  return {
    id: user.id,
    name: user.fullName,
    email: user.email,
    phone: user.phoneE164,
    role: ROLE_TO_PORTAL[rawRole] || 'admin',
    roles: user.roles,
    permissions: user.permissions,
    mfaEnabled: user.mfaEnabled,
    gates: user.gates,
    status: 'Active',
  };
}

/** Resolves `{ status: 'AUTHENTICATED', user }` or `{ status: 'MFA_REQUIRED' }`. */
export const loginWithPassword = async (email, password) => {
  const res = await request('POST', '/auth/login', { email, password });
  if (res && !res.status && res.user) {
    return { status: 'AUTHENTICATED', user: res.user, token: res.token };
  }
  return res;
};
export const verifyMfa = (code) => request('POST', '/auth/mfa/verify', { code });
export const forgotPassword = (email) => request('POST', '/auth/password/forgot', { email });
export const changePassword = (currentPassword, newPassword) => request('POST', '/auth/password/change', { currentPassword, newPassword });
export const logoutRequest = () => request('POST', '/auth/logout');
export const fetchMe = () => request('GET', '/auth/me');
