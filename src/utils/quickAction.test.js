import { describe, expect, it } from 'vitest';
import { requestQuickAction, takeQuickAction } from './quickAction';

describe('quickAction', () => {
  it('is taken once, by the page it was asked for', () => {
    requestQuickAction('enquiry:new');
    expect(takeQuickAction('kid:enrol')).toBe(false);
    expect(takeQuickAction('enquiry:new')).toBe(true);
    expect(takeQuickAction('enquiry:new')).toBe(false);
  });
});
