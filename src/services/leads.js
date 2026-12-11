// Leads (Enquiries) API client. Contract: docs/design/02_LLD.md section 2.3, plan docs/design/modules/02_leads_demos.md.
import { idempotentPost, request } from './http';

const PAGE_SIZE = 100; // server maximum

/** Loads every page of a list endpoint (the Enquiries page filters and pages on the client for now). */
async function loadAll(path) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const res = await request('GET', `${path}${path.includes('?') ? '&' : '?'}page=${page}&limit=${PAGE_SIZE}`);
    items.push(...res.items);
    if (items.length >= res.total || res.items.length === 0) return items;
  }
}

export const listAllLeads = () => loadAll('/leads');
export const getLead = (id) => request('GET', `/leads/${id}`);
export const createLead = idempotentPost('/leads'); // F-11
export const updateLead = (id, body) => request('PATCH', `/leads/${id}`, body);
export const logLeadActivity = (id, body) => request('POST', `/leads/${id}/activities`, body);
export const changeLeadStage = (id, body) => request('POST', `/leads/${id}/stage`, body);
