import { describe, expect, it } from 'vitest';
import { DOCUMENT_HEADER_REASON, unsupportedReason } from './whatsapp-cloud.js';

const body = { type: 'BODY', text: 'Hi {{1}}' };

describe('unsupportedReason', () => {
  it('allows text, footer and fixed buttons', () => {
    expect(unsupportedReason('UTILITY', [{ type: 'HEADER', format: 'TEXT', text: 'Fees' }, body, { type: 'FOOTER', text: 'LS' }, { type: 'BUTTONS', buttons: [{ type: 'URL', url: 'https://x.in' }, { type: 'QUICK_REPLY' }] }])).toBeNull();
  });

  it('a PDF header is for the Payment receipt automation only', () => {
    expect(unsupportedReason('UTILITY', [{ type: 'HEADER', format: 'DOCUMENT' }, body])).toBe(DOCUMENT_HEADER_REASON);
    expect(unsupportedReason('UTILITY', [{ type: 'HEADER', format: 'DOCUMENT' }, { type: 'BODY', text: 'Hi {{name}}' }])).not.toBe(DOCUMENT_HEADER_REASON);
  });

  it.each([
    ['a picture header', 'UTILITY', [{ type: 'HEADER', format: 'IMAGE' }, body]],
    ['a changing header', 'UTILITY', [{ type: 'HEADER', format: 'TEXT', text: 'Hi {{1}}' }, body]],
    ['named values', 'UTILITY', [{ type: 'BODY', text: 'Hi {{parent_name}}' }]],
    ['a changing link', 'UTILITY', [body, { type: 'BUTTONS', buttons: [{ type: 'URL', url: 'https://x.in/{{1}}' }] }]],
    ['a copy-code button', 'MARKETING', [body, { type: 'BUTTONS', buttons: [{ type: 'COPY_CODE' }] }]],
    ['a carousel', 'MARKETING', [body, { type: 'CAROUSEL' }]],
    ['a login code template', 'AUTHENTICATION', [body]],
  ])('refuses %s', (_name, category, components) => {
    expect(unsupportedReason(category, components)).toEqual(expect.any(String));
  });
});
