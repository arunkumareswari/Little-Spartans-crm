// A coach login without a coach profile cannot be assigned to classes, so Add Account does not create coaches.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = (p) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('Access Management: Add Account', () => {
  it('offers no Coach role and points to People Management > Coaches', () => {
    const page = src('src/portals/admin/AccessManagementModule.jsx');
    expect(page).not.toContain("{ id: 'coach', label: 'Coach', icon: Award },");
    expect(page).toContain('Coaches are added from People Management');
  });

  it('refuses a coach invite before calling the server', () => {
    const hook = src('src/features/access/useAccessApi.js');
    expect(hook.indexOf("if (role === 'coach')")).toBeGreaterThan(-1);
    expect(hook.indexOf("if (role === 'coach')")).toBeLessThan(hook.indexOf('await inviteUser('));
  });

  it('shows a short account code instead of the UUID', () => {
    expect(src('src/features/access/useAccessApi.js')).toContain('code: `USR-');
    const page = src('src/portals/admin/AccessManagementModule.jsx');
    expect(page).toContain('{u.code || u.id}</span>');
    expect(page).toContain('ID: {selectedUser.code || selectedUser.id}');
  });
});
