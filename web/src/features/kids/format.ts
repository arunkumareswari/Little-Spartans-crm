import type { KidFlag, Phase, Relationship } from './api';

/** 56 → "4 y 8 m" */
export function formatAge(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  return y === 0 ? `${m} m` : m === 0 ? `${y} y` : `${y} y ${m} m`;
}

/** "+919840012345" → "+91 98400 12345" */
export function formatPhone(e164: string): string {
  const match = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return match ? `+91 ${match[1]} ${match[2]}` : e164;
}

export const PHASE_LABEL: Record<Phase, string> = { UPCOMING: 'Starting soon', RUNNING: 'Running', ENDED: 'Ended', WITHDRAWN: 'Withdrawn' };
export const RELATIONSHIP_LABEL: Record<Relationship, string> = { MOTHER: 'Mother', FATHER: 'Father', GUARDIAN: 'Guardian', OTHER: 'Other' };
export const FLAG_LABEL: Record<KidFlag, string> = {
  specialNeeds: 'Special needs',
  outsideAgeBand: 'Outside age band',
  reEnrolled: 'Re-enrolled',
  endingSoon: 'Ending soon',
};

export const fullName = (k: { firstName: string; lastName: string | null }) => [k.firstName, k.lastName].filter(Boolean).join(' ');

export const CONSENT_LABEL = {
  DATA_PROCESSING: 'Data processing',
  PHOTO_VIDEO_CAPTURE: 'Photos and videos',
  WHATSAPP_UTILITY: 'WhatsApp updates',
} as const;
