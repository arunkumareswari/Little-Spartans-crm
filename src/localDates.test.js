// Calendar dates must be the viewer's own day: toISOString() gives the UTC day, which in India is yesterday until 05:30.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});
const UTC_DAY = /(new Date\([^)]*\)|\bnow|\byest|\btomorrow|\bmonday|\bsunday|\bsevenDaysAgo)\.toISOString\(\)\.(split\('T'\)\[0\]|slice\(0, ?10\))/;
// Out of scope or unused screens.
const SKIP = /\.test\.|CrmContext|FeesPayments|Certificates|portals[\\/]parent|services[\\/]/;

describe('calendar dates', () => {
  it('no screen takes "today" from the UTC date', () => {
    const offenders = ['src/portals', 'src/components', 'src/features']
      .flatMap((d) => walk(resolve(process.cwd(), d)))
      .filter((f) => /\.(js|jsx)$/.test(f) && !SKIP.test(f))
      .filter((f) => readFileSync(f, 'utf8').split('\n').some((l) => UTC_DAY.test(l) && !/download|filename/i.test(l)));
    expect(offenders).toEqual([]);
  });
});
