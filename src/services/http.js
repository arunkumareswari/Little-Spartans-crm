// Small fetch wrapper for the Little Spartans API (same-origin `/api/v1`, cookie session).
// Server errors are RFC 9457 problem+json: { title, status, code, detail }.

const BASE = '/api/v1';

// ─── Plain-language messages ─────────────────────────────────────────
// The server's messages are written for staff, but a few carry system words (lead, stage, record ids) or
// raw field checks. Every error passes through here so what people read is short and clear.

/** Messages by error code, where the server's own words are too technical. */
const BY_CODE = {
  STAGE_NOT_ALLOWED: 'This enquiry is already in that status. Refresh the page to see the latest.',
  LEAD_NOT_OPEN: 'This enquiry is closed. Reopen it first, then try again.',
  LEAD_ALREADY_CONVERTED: 'This child is already enrolled as a student.',
  LEAD_HAS_LIVE_DEMO: 'This enquiry still has a demo booked. Mark the demo as attended or cancel it first.',
  DEMO_ALREADY_BOOKED: 'This enquiry already has a demo booked. Reschedule or cancel that demo instead.',
  DEMO_ALREADY_EXISTS: 'This enquiry already had a demo. Use Reschedule to pick another day.',
  STALE: 'Someone changed this just now. Refresh the page and try again.',
  DEMO_CHANGED: 'This demo was changed just now. Refresh the page and try again.',
  IDEMPOTENCY_IN_PROGRESS: 'Still saving your last request. Please wait a moment.',
  IDEMPOTENCY_KEY_REUSED: 'This form was already sent. Refresh the page and try again.',
  DUPLICATE: 'This already exists. Use a different name.',
  REFERENCE_CONFLICT: 'This is linked to other records, so it cannot be changed this way. Refresh and try again.',
  NOT_FOUND: 'We could not find this. It may have been deleted. Refresh the page.',
  ROUTE_NOT_FOUND: 'Something went wrong on our side. Please refresh the page.',
  RATE_LIMITED: 'Too many tries. Please wait a minute and try again.',
  UNAUTHENTICATED: 'Your session has ended. Please sign in again.',
  FORBIDDEN: 'You do not have permission to do this. Ask the Admin if you need it.',
  INTERNAL_ERROR: 'Something went wrong on our side. Please try again in a moment.',
  NETWORK: 'Cannot reach the server. Check your internet and try again.',
};

/** By HTTP status, when the answer carries nothing usable. */
const BY_STATUS = {
  400: 'Some details are not right. Please check the form.',
  401: BY_CODE.UNAUTHENTICATED,
  403: BY_CODE.FORBIDDEN,
  404: BY_CODE.NOT_FOUND,
  409: 'This clashes with something already saved. Refresh the page and try again.',
  413: 'The file is too large. Please pick a smaller one.',
  422: 'This cannot be done right now. Please check the details.',
  429: BY_CODE.RATE_LIMITED,
};

/** "child/dob" or "enrolment.startDate" -> "Start date". */
function fieldName(path) {
  const last = String(path || '').split(/[/.]/).filter((p) => p && !/^\d+$/.test(p)).pop() || '';
  const known = { dob: 'Date of birth', phoneE164: 'Phone', phone: 'Phone', batchId: 'Batch', centerId: 'Centre', programId: 'Program', planId: 'Plan', childId: 'Kid', coachId: 'Coach', amountInr: 'Amount', priceInr: 'Price' };
  if (known[last]) return known[last];
  const words = last.replace(/Id$/, '').replace(/Inr$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : '';
}

/** Raw field checks ("String must contain at least 3 character(s)") in plain words. */
function fieldMessage(message) {
  const m = String(message || '');
  let r;
  if (/^Required$|received (null|undefined)|^Expected .+, received/.test(m)) return 'is missing';
  if ((r = m.match(/at least (\d+) character/))) return `needs at least ${r[1]} letters`;
  if ((r = m.match(/at most (\d+) character/))) return `can have at most ${r[1]} letters`;
  if ((r = m.match(/greater than or equal to (\d+)/))) return `must be ${r[1]} or more`;
  if ((r = m.match(/less than or equal to (\d+)/))) return `must be ${r[1]} or less`;
  if (/Invalid (uuid|input|enum|date|string)|Invalid$/i.test(m)) return 'is not valid';
  return null; // the server's own sentence, shown as it is
}

/** Server wording uses "lead" for an enquiry. */
const plainWords = (text) => text.replace(/\blead\b/g, 'enquiry').replace(/\bLead\b/g, 'Enquiry').replace(/\bleads\b/g, 'enquiries');

/** The message a person reads for a failed request. */
export function friendlyMessage(status, body) {
  const code = body?.code;
  // For these the server's own sentence is kept when it has one.
  const ownWords = ['FORBIDDEN', 'UNAUTHENTICATED', 'RATE_LIMITED'].includes(code) && body?.detail && !/^(Forbidden|Unauthorized|Too Many)/i.test(body.detail);
  if (code && BY_CODE[code] && !ownWords) return BY_CODE[code];
  const errors = Array.isArray(body?.errors) ? body.errors.filter((e) => e && typeof e === 'object' && 'message' in e) : [];
  if (errors.length > 0 && (code === 'VALIDATION_ERROR' || /highlighted fields|fields are invalid/i.test(body?.detail || ''))) {
    const lines = errors.slice(0, 3).map((e) => {
      const name = fieldName(e.path);
      const msg = fieldMessage(e.message);
      // A sentence from the server ("Enter a valid 10-digit mobile number") reads fine alone.
      if (msg === null) return `${String(e.message).replace(/\.$/, '')}.`;
      return name ? `${name} ${msg}.` : `This ${msg}.`;
    });
    return lines.join(' ');
  }
  const detail = body?.detail || '';
  const technical = !detail || /not found$|does not exist|Request failed|Internal|Prisma|Error:|Validation failed|One or more fields/i.test(detail);
  if (technical) return BY_STATUS[status] || (status >= 500 ? BY_CODE.INTERNAL_ERROR : 'Something went wrong. Please try again.');
  return plainWords(detail);
}

export class ApiError extends Error {
  constructor(status, body) {
    super(friendlyMessage(status, body));
    /** The server's own words, kept for logs and tests. */
    this.detail = body?.detail || body?.title || null;
    this.name = 'ApiError';
    this.status = status;
    this.code = body?.code || null;
    /** Field errors or rule details from the problem body (e.g. OUTSIDE_AGE_BAND numbers). */
    this.errors = body?.errors ?? null;
  }
}

/** Sent on window when the server answers 401 outside the sign-in calls: the session may have ended. */
export const SIGNED_OUT_EVENT = 'little-spartans:signed-out';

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
    throw new ApiError(0, { code: 'NETWORK' });
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/') && typeof window !== 'undefined') window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
    throw new ApiError(res.status, data);
  }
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
