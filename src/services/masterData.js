// Sports programs and academy centres (master data, admin writes). Contract: LLD 2.5.
import { request } from './http';

const PAGE_SIZE = 100;

async function listAll(path) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const res = await request('GET', `${path}?page=${page}&limit=${PAGE_SIZE}`);
    items.push(...res.items);
    if (items.length >= res.total || res.items.length === 0) return items;
  }
}

/** Every program, active or not. */
export const listAllPrograms = () => listAll('/programs');
/** Body: { name, family, minAgeMonths, maxAgeMonths, defaultSessionsTotal?, termWeeks?, descriptionMd?, status? } */
export const createProgram = (body) => request('POST', '/programs', body);
export const updateProgram = (id, body) => request('PATCH', `/programs/${id}`, body);

/** Every centre, active or not. */
export const listAllCenters = () => listAll('/centers');
/** Body: { name, address, venueType?, spaceDetails?, venueManagerName?, venueManagerPhone? } */
export const createCenter = (body) => request('POST', '/centers', body);
export const updateCenter = (id, body) => request('PATCH', `/centers/${id}`, body);
/** Body: { confirm: true, reason } */
export const deactivateCenter = (id, body) => request('POST', `/centers/${id}/deactivate`, body);
export const activateCenter = (id, body) => request('POST', `/centers/${id}/activate`, body);
