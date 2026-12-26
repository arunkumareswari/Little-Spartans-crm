/** What a parent agreed to receive. */
export interface WhatsappConsent {
  whatsappOptIn: boolean;
  whatsappMarketingOptIn: boolean;
}

/** Meta's category decides which consent a template needs. A category we do not know counts as marketing. */
export function isMarketing(category: string | null | undefined): boolean {
  return !['UTILITY', 'AUTHENTICATION'].includes((category ?? '').toUpperCase());
}

/** Whether this parent agreed to a template of this category. */
export function hasConsent(parent: WhatsappConsent, category: string | null | undefined): boolean {
  return isMarketing(category) ? parent.whatsappMarketingOptIn : parent.whatsappOptIn;
}
