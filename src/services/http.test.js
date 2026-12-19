import { describe, expect, it, vi } from 'vitest';
import { ApiError, idempotentPost, request } from './http';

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

describe('idempotentPost (F-11)', () => {
  const keyOf = (fetch, call) => fetch.mock.calls[call][1].headers['Idempotency-Key'];

  it('a retry of the same submit after a network error sends the same key', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(reply(201, { id: 'k1' }));
    vi.stubGlobal('fetch', fetch);
    const enrol = idempotentPost('/kids');
    await expect(enrol({ child: { firstName: 'Aarav' } })).rejects.toMatchObject({ code: 'NETWORK' });
    expect(await enrol({ child: { firstName: 'Aarav' } })).toEqual({ id: 'k1' });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(keyOf(fetch, 0)).toMatch(/^[0-9a-f-]{36}$/);
    expect(keyOf(fetch, 1)).toBe(keyOf(fetch, 0));
  });

  it('a double click while pending sends one request with one key', async () => {
    let answer;
    const fetch = vi.fn().mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    vi.stubGlobal('fetch', fetch);
    const enrol = idempotentPost('/kids');
    const first = enrol({ child: { firstName: 'Aarav' } });
    const second = enrol({ child: { firstName: 'Aarav' } });
    answer(reply(201, { id: 'k1' }));
    expect(await Promise.all([first, second])).toEqual([{ id: 'k1' }, { id: 'k1' }]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('a new submit sends a new key: after a success, or with a different body', async () => {
    const fetch = vi.fn().mockResolvedValue(reply(201, { id: 'x' }));
    vi.stubGlobal('fetch', fetch);
    const enrol = idempotentPost('/kids');
    await enrol({ child: { firstName: 'Aarav' } });
    await enrol({ child: { firstName: 'Aarav' } }); // the user really enrols again
    vi.stubGlobal('fetch', fetch.mockRejectedValueOnce(new TypeError('Failed to fetch')));
    await enrol({ child: { firstName: 'Diya' } }).catch(() => {});
    await enrol({ child: { firstName: 'Kavin' } }); // the form changed after the failure: a new submit
    const keys = fetch.mock.calls.map((_, i) => keyOf(fetch, i));
    expect(new Set(keys).size).toBe(4);
  });

  it('plain requests send no Idempotency-Key', async () => {
    const fetch = vi.fn().mockResolvedValue(reply(200, {}));
    vi.stubGlobal('fetch', fetch);
    await request('POST', '/auth/login', { email: 'a@b.c' });
    await request('GET', '/kids');
    expect(fetch.mock.calls[0][1].headers['Idempotency-Key']).toBeUndefined();
    expect(fetch.mock.calls[1][1].headers).toBeUndefined();
  });
});

describe('friendlyMessage', () => {
  it('turns system words and raw field checks into plain sentences', async () => {
    const { friendlyMessage } = await import('./http');
    expect(friendlyMessage(422, { code: 'STAGE_NOT_ALLOWED', detail: 'A contacted lead cannot be moved to contacted.' })).toBe('This enquiry is already in that status. Refresh the page to see the latest.');
    expect(friendlyMessage(404, { code: 'NOT_FOUND', detail: 'Batch 0190-abc not found' })).toMatch(/could not find this/);
    expect(friendlyMessage(500, {})).toMatch(/on our side/);
    expect(friendlyMessage(400, { code: 'VALIDATION_ERROR', detail: 'One or more fields are invalid', errors: [{ path: '/child/firstName', message: 'String must contain at least 2 character(s)' }] })).toBe('First name needs at least 2 letters.');
    expect(friendlyMessage(400, { code: 'VALIDATION_ERROR', detail: 'Please fix the highlighted fields', errors: [{ path: 'phone', message: 'Enter a valid 10-digit mobile number' }] })).toBe('Enter a valid 10-digit mobile number.');
    expect(friendlyMessage(422, { code: 'X', detail: 'This lead already has a demo booked.' })).toBe('This enquiry already has a demo booked.');
    expect(friendlyMessage(422, { code: 'OUTSIDE_AGE_BAND', detail: 'The child is 1 year old, but Movers is for 3 years to 5 years.' })).toBe('The child is 1 year old, but Movers is for 3 years to 5 years.');
  });
});
