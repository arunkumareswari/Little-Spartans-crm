// F-08: the web reads every page of the compensation lists.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { listCredits } from './compensation';

const reply = (body) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });

afterEach(() => vi.unstubAllGlobals());

describe('listCredits', () => {
  it('follows the pages until the total is reached', async () => {
    const fetch = vi.fn((url) => reply({ total: 2, items: [{ id: String(url).includes('page=2') ? 'b' : 'a' }] }));
    vi.stubGlobal('fetch', fetch);
    expect((await listCredits({ status: 'AVAILABLE' })).map((c) => c.id)).toEqual(['a', 'b']);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(String(fetch.mock.calls[1][0])).toContain('status=AVAILABLE&page=2&limit=500');
  });
});
