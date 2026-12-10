// Small fetch wrapper for the Little Spartans API (same-origin `/api/v1`, cookie session).
// Server errors are RFC 9457 problem+json: { title, status, code, detail }.

const BASE = '/api/v1';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.detail || body?.title || `Request failed (${status})`);
    this.name = 'ApiError';
    this.status = status;
    this.code = body?.code || null;
    /** Field errors or rule details from the problem body (e.g. OUTSIDE_AGE_BAND numbers). */
    this.errors = body?.errors ?? null;
  }
}

export async function request(method, path, body, { idempotencyKey } = {}) {
  const headers = {
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(idempotencyKey && method === 'POST' ? { 'Idempotency-Key': idempotencyKey } : {}),
  };
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: 'include',
      headers: Object.keys(headers).length ? headers : undefined,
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

/**
 * F-11: a POST that creates something, sent with an Idempotency-Key so the server creates it only once.
 * One key per submit: a double click while the request is pending shares that request, and a retry of
 * the same form (same body) after a failure, such as a network error, reuses the key, so if the first
 * attempt did reach the server it answers with the record it already made. A successful submit, or a
 * different body, starts a new submit with a new key.
 */
export function idempotentPost(path) {
  let current = null; // { key, body, pending }
  return function submit(body) {
    const json = JSON.stringify(body ?? null);
    if (current && current.body === json) {
      if (current.pending) return current.pending;
    } else {
      current = { key: crypto.randomUUID(), body: json, pending: null };
    }
    const attempt = current;
    attempt.pending = request('POST', path, body, { idempotencyKey: attempt.key }).then(
      (data) => {
        if (current === attempt) current = null; // done: the next submit is a new one
        return data;
      },
      (error) => {
        attempt.pending = null; // failed: a retry of the same form keeps the key
        throw error;
      },
    );
    return attempt.pending;
  };
}
