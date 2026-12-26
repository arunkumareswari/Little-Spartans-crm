import { describe, expect, it } from 'vitest';
import { unsupportedReason } from './whatsapp-cloud.js';

const body = { type: 'BODY', text: 'Hi {{1}}' };

describe('unsupportedReason', () => {
  it('allows text, footer and fixed buttons', () => {
    expect(unsupportedReason('UTILITY', [{ type: 'HEADER', format: 'TEXT', text: 'Fees' }, body, { type: 'FOOTER', text: 'LS' }, { type: 'BUTTONS', buttons: [{ type: 'URL', url: 'https://x.in' }, { type: 'QUICK_REPLY' }] }])).toBeNull();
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
