// Findings of the screen walk-through: no out-of-scope entries, no payment widgets, no made-up counts or people.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = (p) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('screen check findings', () => {
  it('the Coach menu has no Announcements', () => {
    const coachMenu = src('src/components/common/portalNav.js').match(/export const COACH_NAV = \[([\s\S]*?)\];/)[1];
    expect(coachMenu).toContain("'profile'");
    expect(coachMenu).not.toContain('announcements');
  });

  it('Access Management counts the centres it loaded', () => {
    const page = src('src/portals/admin/AccessManagementModule.jsx');
    expect(page).not.toMatch(/All Centers \(5\)|5 Active Centers|all 5 centers|5-center/);
    expect(page).toContain('All Centers ({ACADEMY_CENTERS.length})');
  });

  it('Settings has no stock photo, fake alert or made-up profile: it uses the shared page header', () => {
    const page = src('src/portals/admin/AcademySettings.jsx');
    expect(page).not.toMatch(/images\.unsplash\.com\/photo-1535713875002|pending setting verification|>Super Admin</);
    expect(page).toContain('<PageHeader />');
  });

  it('shows no revenue, fee export or fee status', () => {
    expect(src('src/portals/admin/ReportsAnalytics.jsx')).not.toContain('<RevenueTrendChart');
    expect(src('src/portals/admin/ReportsSettingsModule.jsx')).not.toMatch(/Financial Audit Pack|value="fees"|value="payments"/);
    expect(src('src/portals/admin/StudentManagement.jsx')).not.toMatch(/Fee Status|feeStatus \|\| 'Not billed yet'/);
  });
});
