import { describe, expect, it } from 'vitest';
import { exportEquipmentToCsv } from './equipmentService';

describe('R2-03 equipment CSV export', () => {
  it('neutralises formula text in free-text columns and keeps quantities numeric', () => {
    const csv = exportEquipmentToCsv([{ id: 'EQ-1', name: '=HYPERLINK("http://x")', category: 'Balls', location: 'KK Nagar', totalQty: 10, availableQty: -1, damagedQty: 0, missingQty: 0, condition: 'Good', purchaseDate: '', lastInspectionDate: '', lastUpdatedBy: '@admin', remarks: 'Cones, "orange"' }]);
    const row = csv.split('\n')[1];
    expect(row).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(row).toContain(`"'@admin"`);
    expect(row).toContain('"-1"');
    expect(row).toContain('"Cones, ""orange"""');
  });
});
