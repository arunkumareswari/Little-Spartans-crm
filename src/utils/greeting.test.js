import { describe, expect, it } from 'vitest';
import { getTimeBasedGreeting, resolveGreetingDisplayName } from './greeting';

const at = (h, m = 0) => new Date(2026, 11, 9, h, m);

describe('getTimeBasedGreeting', () => {
  it.each([
    [5, 0, 'Good Morning'],
    [11, 59, 'Good Morning'],
    [12, 0, 'Good Afternoon'],
    [16, 59, 'Good Afternoon'],
    [17, 0, 'Good Evening'],
    [20, 59, 'Good Evening'],
    [21, 0, 'Good Night'],
    [2, 0, 'Good Night'],
    [4, 59, 'Good Night'],
  ])('%i:%i is %s', (h, m, expected) => {
    expect(getTimeBasedGreeting(at(h, m))).toBe(expected);
  });
});

describe('resolveGreetingDisplayName', () => {
  it('prefers the name, then the role', () => {
    expect(resolveGreetingDisplayName({ name: '  Priya  ' })).toBe('Priya');
    expect(resolveGreetingDisplayName({ role: 'Coach' })).toBe('Coach');
    expect(resolveGreetingDisplayName(null)).toBe('Admin');
  });
});
