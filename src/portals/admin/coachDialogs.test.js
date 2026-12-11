// The coach dialogs cover the whole window: inside the page's animated container they were cut off.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/portals/admin/CoachManagement.jsx'), 'utf8');

describe('Coach Management dialogs', () => {
  it.each(['isAddOpen', 'viewingCoach', 'editingCoach && editFormData', 'showConfirmSaveModal', 'inviteInfo', 'statusDialog'])('%s is rendered on the document body', (flag) => {
    expect(src).toContain(`{${flag} && createPortal(`);
  });
});
