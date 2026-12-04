// Small fetch wrapper for the Little Spartans API (same-origin `/api/v1`, cookie session).
// Server errors are RFC 9457 problem+json: { title, status, code, detail }.

const BASE = '/api/v1';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.detail || body?.title || `Request failed (${status})`);
    this.name = 'ApiError';
    this.status = status;
    this.code = body?.code || null;
  }
}

export async function request(method, path, body) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: 'include',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { code: 'NETWORK', detail: 'Cannot reach the server. Please try again.' });
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}
