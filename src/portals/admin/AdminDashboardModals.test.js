// The only quick-add on the Admin dashboard is the enquiry; the unreachable student and payment forms are gone.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/portals/admin/AdminDashboard.jsx'), 'utf8');

describe('AdminDashboard quick-add', () => {
  it('has only the enquiry form', () => {
    expect(src).toContain("modalType === 'enquiry'");
    expect(src).not.toMatch(/modalType === 'student'|modalType === 'payment'|handleQuickPayment|Record Fee Collection/);
  });
});
