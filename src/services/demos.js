// Demo bookings API client. Contract: docs/design/02_LLD.md section 2.3, plan docs/design/modules/02_leads_demos.md.
import { request } from './http';

const PAGE_SIZE = 100;

export async function listAllDemos() {
  const items = [];
  for (let page = 1; ; page += 1) {
    const res = await request('GET', `/demos?page=${page}&limit=${PAGE_SIZE}`);
    items.push(...res.items);
    if (items.length >= res.total || res.items.length === 0) return items;
  }
}

export const bookDemo = (body) => request('POST', '/demos', body);
/** The parent wants another day: the SAME booking moves (code unchanged, count +1). Works while booked and after a missed or cancelled demo. Body: { centerId, programId, demoDate, startTime }. */
export const rescheduleDemo = (id, body) => request('POST', `/demos/${id}/reschedule`, body);
/** Needs `{ confirm: true, reason }`; `loseLead: true` = "Lost demo request". */
export const cancelDemo = (id, body) => request('POST', `/demos/${id}/cancel`, body);
export const listCoaches = () => request('GET', '/demos/coaches');
/** `{ coachId: uuid | null }`; only while the demo is booked. */
export const assignDemoCoach = (id, body) => request('POST', `/demos/${id}/coach`, body);
/** `{ outcome: 'ATTENDED' | 'NO_SHOW' }`; changing an existing mark also needs `{ confirm: true, reason }`. */
export const markDemo = (id, body) => request('POST', `/demos/${id}/mark`, body);

/**
 * The classes a parent can come to for a demo: upcoming classes of the centre's active batches for this program.
 * -> [{ date: 'YYYY-MM-DD', startTime: 'HH:MM', endTime, batchId, batchName, seatsLeft }], earliest first.
 */
export const listDemoOpenings = (centerId, programId) =>
  request('GET', `/demos/openings?centerId=${encodeURIComponent(centerId)}&programId=${encodeURIComponent(programId)}`);
