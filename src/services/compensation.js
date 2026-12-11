// Compensation credits and make-up bookings (Admin). Contract: docs/design/modules/07_compensation.md
import { request } from './http';

const qs = (query) => {
  const s = Object.entries(query).filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  return s ? '?' + s : '';
};

// The server sends a page at a time (F-08): read every page so nothing is left out.
const allPages = async (path, query) => {
  const items = [];
  for (let page = 1; ; page += 1) {
    const res = await request('GET', path + qs({ ...query, page, limit: 500 }));
    items.push(...res.items);
    if (!res.total || items.length >= res.total || res.items.length === 0) return items;
  }
};

/** Credits earned from absences. Query: childId, status (AVAILABLE, USED, EXPIRED, VOID). */
export const listCredits = (query = {}) => allPages('/compensation-credits', query);
/** Make-up sessions the kid can be booked into. Resolves { balance, sessions }. */
export const eligibleSessions = (childId) => request('GET', '/compensations/eligible-sessions' + qs({ childId }));
/** Bookings. Query: childId, status, from, to. */
export const listBookings = (query = {}) => allPages('/compensations', query);
/** Books a make-up session; the oldest valid credit is used. */
export const bookMakeup = (childId, sessionId) => request('POST', '/compensations', { childId, sessionId });
export const cancelBooking = (id, reason) => request('POST', `/compensations/${id}/cancel`, { reason });
/** Admin and Super Coach: counts for one centre, no kid named. → { pendingAllocations, availableSlots, scheduled, completed } */
export const compensationSummary = (centerId) => request('GET', '/compensations/summary' + qs({ centerId }));
