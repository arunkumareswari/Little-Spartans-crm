import { describe, expect, it } from 'vitest';
import { fullPath, NAVIGATION } from './navigation';

describe('navigation config', () => {
  it('admin has the 9 workflow items in order (UX review IA)', () => {
    expect(NAVIGATION.ADMIN.items.map((i) => i.label)).toEqual([
      'Today', 'Leads', 'Demos', 'Kids', 'Classes', 'Attendance', 'Comp & Breaks', 'Messages', 'Reports',
    ]);
  });

  it.each(Object.values(NAVIGATION))('$label: bottom nav has at most 4 items (+ More)', (nav) => {
    expect(nav.items.filter((i) => i.bottomNav).length).toBeLessThanOrEqual(4);
  });

  it.each(Object.values(NAVIGATION))('$label: every path is unique and every item cites requirements', (nav) => {
    const paths = [...nav.items, ...nav.secondary].map((i) => fullPath(nav, i));
    expect(new Set(paths).size).toBe(paths.length);
    for (const item of [...nav.items, ...nav.secondary]) {
      expect(item.requirements.length).toBeGreaterThan(0);
    }
  });

  it('has no separate Parents page: guardians live inside the kid record', () => {
    const labels = Object.values(NAVIGATION).flatMap((n) => [...n.items, ...n.secondary]).map((i) => i.label.toLowerCase());
    expect(labels.filter((l) => l === 'parents' || l === 'people management')).toEqual([]);
  });

  it('does not expose out-of-scope modules (payments, B2B, competitions)', () => {
    const labels = Object.values(NAVIGATION)
      .flatMap((n) => [...n.items, ...n.secondary])
      .map((i) => i.label.toLowerCase());
    for (const banned of ['payments?', 'fees?', 'invoices?', 'schools?', 'competitions?', 'tournaments?']) {
      const pattern = new RegExp(`\\b${banned}\\b`);
      expect(labels.filter((l) => pattern.test(l))).toEqual([]);
    }
  });
});
