// Class title on the cards, toasts above the + button, and only real demo statuses.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = (p) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('last minor findings', () => {
  it('class cards show the class title first', () => {
    const page = src('src/portals/admin/programs/ClassSchedulesPage.jsx');
    expect(page).not.toContain('{sch.batch || sch.className}');
    expect(page).toContain('{sch.className || sch.batch}');
  });

  it('toasts sit at the top right, clear of the + button', () => {
    expect(src('src/components/common/ToastContainer.jsx')).toContain('fixed top-5 right-5 z-[10000]');
  });

  it('the demo status lists offer only statuses the server records', () => {
    const page = src('src/portals/admin/DemoManagementModule.jsx');
    expect(page).not.toContain('Object.values(DEMO_STATUSES)');
    expect(page).toContain('const SETTABLE_STATUSES = [DEMO_STATUSES.ATTENDED, DEMO_STATUSES.NO_SHOW, DEMO_STATUSES.CANCELLED];');
  });
});
