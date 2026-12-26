// Kids and enrolments API. Contract: docs/design/modules/03_kids_enrolments.md
import { idempotentPost, request } from './http';

// One request in practice: each page costs the server a read of every kid, so many small pages are slow.
const PAGE_SIZE = 5000;

/** Enrols a new kid. With `leadId` the lead is marked Converted in the same transaction (rule L-12). */
export const enrolNewKid = idempotentPost('/kids'); // F-11: one kid per submit, even on retry

/** Every kid, one row each (the list pages are followed until the total is reached). */
export async function listAllKids() {
  const items = [];
  for (let page = 1; ; page += 1) {
    const res = await request('GET', `/kids?page=${page}&limit=${PAGE_SIZE}`);
    items.push(...res.items);
    if (items.length >= res.total || res.items.length === 0) return items;
  }
}

export const getKid = (id) => request('GET', `/kids/${id}`);
/** Internal staff comments, newest first. */
export const listKidComments = async (id) => (await request('GET', `/kids/${id}/comments`)).items;
export const addKidComment = (id, body) => request('POST', `/kids/${id}/comments`, { body });
/** Body: { firstName?, lastName?, dob?, gender?, specialNeeds? } */
export const updateKid = (id, body) => request('PATCH', `/kids/${id}`, body);
/** Body: { fullName?, email?, relationship? } (the mobile number is the parent's login and is not edited here). */
export const updateGuardian = (kidId, parentId, body) => request('PATCH', `/kids/${kidId}/guardians/${parentId}`, body);
/** Body: { utility, marketing } (what the parent agreed to receive on WhatsApp; it is the same for all their kids). */
export const setWhatsappConsent = (kidId, parentId, body) => request('PUT', `/kids/${kidId}/guardians/${parentId}/whatsapp-consent`, body);
/** Medical notes are separate and need their own permission: { specialNeedsNotes, medicalNotes } */
export const getKidSensitive = (id) => request('GET', `/kids/${id}/sensitive`);
export const putKidSensitive = (id, body) => request('PUT', `/kids/${id}/sensitive`, body);
/** Body: { confirm: true, reason, effectiveDate, version } (version = the enrolment's version). */
/** A pending pack (enrolled, waiting for payment) joins the class lists; needs a recorded payment. */
export const activateEnrolment = (enrolmentId) => request('POST', `/enrolments/${enrolmentId}/activate`);
export const withdrawEnrolment = (enrolmentId, body) => request('POST', `/enrolments/${enrolmentId}/withdraw`, body);
/** Every class of an enrolment: [{ date, startTime, endTime, status, number, coaches, place }]. */
export const listEnrolmentClasses = async (enrolmentId) => (await request('GET', `/enrolments/${enrolmentId}/classes`)).items;
/** Body: { batchId, startDate, planId?, dob | childId }: class count, first and last class. Writes nothing. */
export const previewEnrolment = (body) => request('POST', '/enrolments/preview', body);
/** Body: { batchId, startDate?, planId?, sessionsTotal? } */
export const addEnrolment = (kidId, body) => request('POST', `/kids/${kidId}/enrolments`, body);
