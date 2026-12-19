// Coaches API. Contract: docs/design/modules/04_coaches.md
import { request } from './http';

const PAGE_SIZE = 100;

/** Every coach, one row each (the list pages are followed until the total is reached). */
export async function listAllCoaches() {
  const items = [];
  for (let page = 1; ; page += 1) {
    const res = await request('GET', `/coaches?page=${page}&limit=${PAGE_SIZE}`);
    items.push(...res.items);
    if (items.length >= res.total || res.items.length === 0) return items;
  }
}

/** Onboards a coach (login + profile in one transaction). Resolves to { coach, inviteUrl }. */
export const createCoach = (body) => request('POST', '/coaches', body);
/** Body: { version, fullName?, phone?, dob?, gender?, address?, whatsapp?, specialization?, experienceYears?, qualifications?, certification?, skills? } */
export const updateCoach = (id, body) => request('PATCH', `/coaches/${id}`, body);
/** Body: { confirm: true, reason, version } */
export const deactivateCoach = (id, body) => request('POST', `/coaches/${id}/deactivate`, body);
export const reactivateCoach = (id, body) => request('POST', `/coaches/${id}/reactivate`, body);
/** Deletes for good a coach with no history. Body: { confirm: true, reason } */
export const deleteCoach = (id, body) => request('DELETE', `/coaches/${id}`, body);
/** Body: { photo } as a JPEG/PNG data URL, up to 2 MB. */
export const putCoachPhoto = (id, photo) => request('PUT', `/coaches/${id}/photo`, { photo });
export const resendCoachInvite = (id) => request('POST', `/coaches/${id}/invite`);
export const getCoachAudit = (id) => request('GET', `/coaches/${id}/audit`);
/** KYC and bank details: masked unless `reveal` (admin only, audited). */
export const getCoachSensitive = (id, reveal = false) => request('GET', `/coaches/${id}/sensitive${reveal ? '?reveal=true' : ''}`);
/** Body: { confirm: true, reason, aadhaar?, pan?, bankAccount?, ifsc?, bankName?, branch?, accountHolder? } */
export const putCoachSensitive = (id, body) => request('PUT', `/coaches/${id}/sensitive`, body);
