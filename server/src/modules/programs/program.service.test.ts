import { describe, expect, it } from 'vitest';
import { BusinessRuleError } from '../../core/errors.js';
import { assertValidAgeBand } from './program.service.js';

describe('assertValidAgeBand', () => {
  it('accepts a band where max is greater than min (e.g. Graspers 18–30 months)', () => {
    expect(() => assertValidAgeBand(18, 30)).not.toThrow();
  });

  it.each([
    [30, 30],
    [42, 30],
    [-1, 12],
  ])('rejects min=%i max=%i', (min, max) => {
    expect(() => assertValidAgeBand(min, max)).toThrow(BusinessRuleError);
  });
});
