// Public enquiry form API (no sign-in). Contract: LLD 2.2 `/api/v1/public`.
import { request } from './http';

export const fetchPublicCenters = () => request('GET', '/public/centers');
export const fetchPublicPrograms = () => request('GET', '/public/programs');
/** The program's upcoming classes at the centre: [{ date, startTime, endTime }]. */
export const fetchClassTimes = (centerId, programId) =>
  request('GET', `/public/class-times?centerId=${encodeURIComponent(centerId)}&programId=${encodeURIComponent(programId)}`);
export const submitEnquiry = (body) => request('POST', '/public/enquiries', body);
