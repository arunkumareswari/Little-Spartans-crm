// The Admin dashboard has no forms of its own: its quick actions open the real form on the page that owns it.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p) => readFileSync(resolve(process.cwd(), p), 'utf8');
const src = read('src/portals/admin/AdminDashboard.jsx');

describe('AdminDashboard quick actions', () => {
  it('has no form of its own', () => {
    expect(src).not.toMatch(/<Modal|modalType|handleCreateEnquiry|handleQuickPayment|Record Fee Collection/);
  });

  it('hands each add action to the page that owns the form', () => {
    for (const [key, page] of [
      ['enquiry:new', 'src/portals/admin/EnquiryManagement.jsx'],
      ['kid:enrol', 'src/portals/admin/StudentManagement.jsx'],
      ['batch:new', 'src/portals/admin/programs/TrainingBatchesPage.jsx'],
    ]) {
      expect(src).toContain(`requestQuickAction('${key}')`);
      expect(read(page)).toContain(`takeQuickAction('${key}')`);
    }
  });

  it('Manage Locations opens Center Management', () => {
    expect(src).toContain("setActiveSubTab('centers')");
  });
});
