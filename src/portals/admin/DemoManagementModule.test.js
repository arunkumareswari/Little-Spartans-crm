// Demo Management: coaches come from the API (useEnquiryApi), never from CrmContext sample data.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/portals/admin/DemoManagementModule.jsx'), 'utf8');

describe('DemoManagementModule source', () => {
  it('reads no CrmContext data', () => {
    expect(src.match(/const \{([^}]*)\} = useCrm\(\);/)[1]).not.toMatch(/\bdata\b/);
    expect(src).not.toMatch(/data\.coaches|filterCoachesForDemo/);
  });

  it('offers the demo coach from the API list', () => {
    expect(src).toContain('api.coaches.map');
  });
});
