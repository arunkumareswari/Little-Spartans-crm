import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';

function mockFetch(status: number, body: unknown) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

afterEach(() => vi.restoreAllMocks());

describe('api client', () => {
  it('builds same-origin URLs with query params and skips empty values', async () => {
    const spy = mockFetch(200, { items: [] });
    await api.get('/centers', { limit: 10, search: '', status: undefined });
    expect(spy).toHaveBeenCalledWith('/api/v1/centers?limit=10', expect.objectContaining({ credentials: 'same-origin', method: 'GET' }));
  });

  it('turns problem+json into an ApiError with field errors', async () => {
    mockFetch(400, { code: 'VALIDATION_ERROR', detail: 'One or more fields are invalid', errors: [{ path: '/name', message: 'Required' }] });
    const error = await api.post('/centers', {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', fieldErrors: [{ path: '/name', message: 'Required' }] });
  });

  it('returns undefined for 204 responses', async () => {
    mockFetch(204, null);
    await expect(api.delete('/centers/1', { confirm: true, reason: 'test' })).resolves.toBeUndefined();
  });

  it('reports network failures in plain language', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(api.get('/auth/me')).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
  });
});
