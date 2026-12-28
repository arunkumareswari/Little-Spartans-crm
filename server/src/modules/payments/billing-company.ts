import type { BillingCompany } from '@prisma/client';

/** KK Nagar is billed by VADR, every other location by Active Kids (the client's rule, 2026-12-28). */
export function billingCompany(centerName: string): BillingCompany {
  return centerName.toLowerCase().replace(/[^a-z]/g, '').includes('kknagar') ? 'VADR' : 'ACTIVE_KIDS';
}

/** "001/1226": the running number of the month (each company counts its own), then the month and year of the payment. */
export function invoiceNumber(sequence: number, paidOn: string): string {
  return `${String(sequence).padStart(3, '0')}/${invoiceMonth(paidOn)}`;
}

/** "2026-12-05" → "1226". */
export const invoiceMonth = (paidOn: string): string => paidOn.slice(5, 7) + paidOn.slice(2, 4);
