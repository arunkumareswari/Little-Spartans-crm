// Public enquiry form API (no sign-in). Contract: LLD 2.2 `/api/v1/public`.
import { request } from './http';

export const fetchPublicCenters = () => request('GET', '/public/centers');
export const fetchPublicPrograms = () => request('GET', '/public/programs');
export const submitEnquiry = (body) => request('POST', '/public/enquiries', body);
