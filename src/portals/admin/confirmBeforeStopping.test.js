// Marking a lead lost and pausing a batch ask first.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = (p) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('confirm before stopping something', () => {
  it('Mark as Lost', () => {
    const page = src('src/portals/admin/EnquiryManagement.jsx');
    const asks = page.indexOf("enquiry as Lost?`)) return;");
    expect(asks).toBeGreaterThan(-1);
    expect(asks).toBeLessThan(page.indexOf('await apiMarkLost(enq)'));
  });

  it('batch Deactivate', () => {
    expect(src('src/portals/admin/programs/TrainingBatchesPage.jsx')).toContain('!window.confirm(`Deactivate batch "${batch.name}"?`)) return;');
  });
});
