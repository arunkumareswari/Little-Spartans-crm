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
/** Classes the kid can be booked into, for one credit or to move one booking. Resolves { balance, sessions }. */
export const eligibleSessions = (childId, { creditId, bookingId } = {}) => request('GET', '/compensations/eligible-sessions' + qs({ childId, creditId, bookingId }));
/** Bookings. Query: childId, centerId, status, from, to. */
export const listBookings = (query = {}) => allPages('/compensations', query);
/** Books a compensation class for one credit. `moveRegular`: the renewed plan starts one class later to make room. */
export const bookMakeup = (childId, sessionId, creditId, moveRegular = false) => request('POST', '/compensations', { childId, sessionId, creditId, moveRegular });
/** Moves a booking to another class; the credit stays the same. */
export const moveBooking = (id, sessionId, moveRegular = false) => request('POST', `/compensations/${id}/move`, { sessionId, moveRegular });
export const cancelBooking = (id, reason) => request('POST', `/compensations/${id}/cancel`, { reason });
/** Admin and Super Coach: counts for one centre, no kid named. → { pendingAllocations, availableSlots, scheduled, completed } */
export const compensationSummary = (centerId) => request('GET', '/compensations/summary' + qs({ centerId }));
