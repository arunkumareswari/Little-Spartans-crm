// WhatsApp consent on an enquiry: sent only when ticked, and shown as ticked only when the server has a date for it.
import { describe, expect, it } from 'vitest';
import { toCreateBody, toUiEnquiry, toUpdateBody } from './enquiryAdapter';

const refs = { centerId: null, programId: null };
const form = { parentName: 'Priya', phone: '9876543210', source: '' };

describe('enquiry WhatsApp consent', () => {
  it('is false unless ticked, each kind apart', () => {
    expect(toCreateBody(form, refs)).toMatchObject({ whatsappConsent: false, whatsappMarketingConsent: false });
    expect(toCreateBody({ ...form, whatsappConsent: true }, refs)).toMatchObject({ whatsappConsent: true, whatsappMarketingConsent: false });
    expect(toUpdateBody({ ...form, whatsappConsent: false, whatsappMarketingConsent: true }, refs, 2)).toMatchObject({ version: 2, whatsappConsent: false, whatsappMarketingConsent: true });
  });

  it('an edit from a form without the boxes (the demo edit) leaves the consent as it is', () => {
    const body = toUpdateBody(form, refs, 2);
    expect(body).not.toHaveProperty('whatsappConsent');
    expect(body).not.toHaveProperty('whatsappMarketingConsent');
  });

  it('an old enquiry with only the general consent is not counted as WhatsApp consent', () => {
    const lead = { id: '1', code: 'ENQ-0001', stage: 'NEW', source: 'WEBSITE', parentName: 'Priya', phoneE164: '+919876543210', consentAt: '2026-12-01T00:00:00Z', whatsappConsentAt: null, whatsappMarketingConsentAt: null };
    expect(toUiEnquiry(lead)).toMatchObject({ whatsappConsent: false, whatsappMarketingConsent: false });
    expect(toUiEnquiry({ ...lead, whatsappConsentAt: '2026-12-02T00:00:00Z' })).toMatchObject({ whatsappConsent: true, whatsappMarketingConsent: false });
  });
});
