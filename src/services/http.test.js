import { describe, expect, it, vi } from 'vitest';
import { ApiError, request } from './http';

const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

describe('request', () => {
  it('sends JSON with the session cookie to the same-origin API', async () => {
    const fetch = vi.fn().mockResolvedValue(reply(200, { ok: true }));
    vi.stubGlobal('fetch', fetch);
    expect(await request('POST', '/auth/login', { email: 'a@b.c' })).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith('/api/v1/auth/login', expect.objectContaining({ method: 'POST', credentials: 'include', body: '{"email":"a@b.c"}' }));
  });

  it('returns null for 204', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(204)));
    expect(await request('POST', '/auth/logout')).toBeNull();
  });

  it('turns a problem+json answer into ApiError with status and code', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(409, { title: 'Conflict', code: 'BATCH_FULL', detail: 'Batch is full' })));
    const err = await request('POST', '/enrolments', {}).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, code: 'BATCH_FULL', message: 'Batch is full' });
  });

  it('reports an unreachable server as status 0, code NETWORK', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(request('GET', '/auth/me')).rejects.toMatchObject({ status: 0, code: 'NETWORK' });
  });
});
