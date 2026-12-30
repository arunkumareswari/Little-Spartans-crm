import { describe, expect, it, vi } from 'vitest';
import { OpenStreetMapPlaceLookup, placeName } from './place-lookup.js';

describe('area name of a position', () => {
  it('reads road, area, city and pincode, without repeats', () => {
    expect(placeName({ road: '2nd Avenue', suburb: 'Anna Nagar', city: 'Chennai', postcode: '600040' })).toBe('2nd Avenue, Anna Nagar, Chennai - 600040');
    expect(placeName({ neighbourhood: 'Anna Nagar', suburb: 'Anna Nagar' })).toBe('Anna Nagar');
    expect(placeName({ postcode: '600040' })).toBeNull();
  });

  it('gives nothing, and no error, when the service fails', async () => {
    const down = vi.fn().mockRejectedValue(new Error('offline'));
    expect(await new OpenStreetMapPlaceLookup(down).find(13.08, 80.21)).toBeNull();
    const busy = vi.fn().mockResolvedValue({ ok: false });
    expect(await new OpenStreetMapPlaceLookup(busy).find(13.08, 80.21)).toBeNull();
  });
});
