// Fee payments the front desk records. Contract: server payment.routes.ts
import { request } from './http';

/** Filter: { childId, month: 'YYYY-MM', method, q, page, limit }. Returns { items, total, collectedInr, page, limit }. */
export function listPayments(filter = {}) {
  const params = new URLSearchParams();
  Object.entries(filter).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') params.set(k, String(v)); });
  return request('GET', `/payments?${params.toString()}`);
}
/** KPI numbers for one month ('YYYY-MM'; empty = this month). */
export const getPaymentSummary = (month) => request('GET', `/payments/summary${month ? `?month=${month}` : ''}`);
export const recordPayment = (body) => request('POST', '/payments', body);
export const updatePayment = (id, body) => request('PATCH', `/payments/${id}`, body);
export const voidPayment = (id, reason) => request('POST', `/payments/${id}/void`, { confirm: true, reason });
export const searchKids = async (search) => (await request('GET', `/kids?limit=8&search=${encodeURIComponent(search)}`)).items;
