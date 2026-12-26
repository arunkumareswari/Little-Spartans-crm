// Staff accounts, permissions and audit trail. Contract: server/src/modules/identity/user.routes.ts, settings.routes.ts, legal.routes.ts.
import { request } from './http';

export async function listAllUsers() {
  const all = [];
  for (let page = 1; ; page += 1) {
    const body = await request('GET', `/users?page=${page}&limit=100`);
    all.push(...body.items);
    if (all.length >= body.total || !body.items.length) return all;
  }
}
export const inviteUser = (body) => request('POST', '/users', body);
export const updateUser = (id, body) => request('PATCH', `/users/${id}`, body);
export const resendInvite = (id) => request('POST', `/users/${id}/resend-invite`);
export const listRolePermissions = async () => (await request('GET', '/settings/role-permissions')).items;
export const listAuditTrail = async (includeSignIns) => (await request('GET', `/settings/audit-log?includeSignIns=${Boolean(includeSignIns)}`)).items;

export const inspectInvite = (token) => request('POST', '/auth/invite/inspect', { token });
export const acceptInvite = (token, password) => request('POST', '/auth/invite/accept', { token, password });
export const resetPassword = (token, password) => request('POST', '/auth/password/reset', { token, password });

export const getTermsDraft = async () => (await request('GET', '/legal-documents/draft')).draft;
export const saveTermsDraft = (content) => request('PUT', '/legal-documents/draft', content);
export const publishTermsDraft = (termsVersion, conductVersion) => request('POST', '/legal-documents/draft/publish', { termsVersion, conductVersion });
export const listAcceptances = async () => (await request('GET', '/legal-documents/acceptances')).items;
/** → { url, kind: 'INVITE' | 'RESET' } */
export const loginLink = (id) => request('POST', `/users/${id}/login-link`);
