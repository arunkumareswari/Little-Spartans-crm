// Coach equipment request: start from the centre's equipment, and keep the form open when the request is refused.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/portals/common/EquipmentManagementModule.jsx'), 'utf8');
const save = src.slice(src.indexOf('const handleSaveRequest'), src.indexOf('const handleSaveReview') > src.indexOf('const handleSaveRequest') ? src.indexOf('const handleSaveReview') : undefined);

describe('equipment request form', () => {
  it('opens on existing equipment when the centre has any', () => {
    expect(src).toContain("equipmentMode: first ? 'existing' : 'new'");
  });

  it('waits for the result and stays open when it fails', () => {
    expect(save).toContain('await submitEquipmentRequest(payload)');
    expect(save.indexOf('result?.success === false) return;')).toBeLessThan(save.indexOf('setIsRequestModalOpen(false)'));
    expect(save.indexOf('result?.success === false) return;')).toBeGreaterThan(-1);
  });
});
