/** Human codes shown in the admin UI. The counters live in `id_sequences` and never reuse a number. */
export const LEAD_SEQUENCE = 'lead';
export const DEMO_SEQUENCE = 'demo';

/** "ENQ-0001". Pads to 4 digits and simply grows after 9999. */
export function formatLeadCode(sequence: number): string {
  return `ENQ-${String(sequence).padStart(4, '0')}`;
}

/** "DEMO-0001". */
export function formatDemoCode(sequence: number): string {
  return `DEMO-${String(sequence).padStart(4, '0')}`;
}
