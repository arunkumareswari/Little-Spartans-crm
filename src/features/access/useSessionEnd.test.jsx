import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { request } from '../../services/http';
import { sessionEndedNote, useSessionEnd } from './useSessionEnd';

const reply = (status) => ({ status, ok: status < 300, json: async () => ({}) });
const server = (meStatus) => {
  const fetch = vi.fn(async (url) => reply(url.endsWith('/auth/me') ? meStatus : 401));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};
const load = () => Promise.all(['/kids', '/batches'].map((p) => request('GET', p).catch(() => {})));
const settle = () => new Promise((r) => setTimeout(r, 20));
afterEach(() => { cleanup(); sessionEndedNote.clear(); vi.unstubAllGlobals(); });

describe('useSessionEnd', () => {
  it('signs out once, with a message, when the server says the session is over', async () => {
    const fetch = server(401);
    const logout = vi.fn();
    renderHook(() => useSessionEnd(true, logout));
    await load();
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    await settle();
    expect(logout).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls.filter(([u]) => u.endsWith('/auth/me'))).toHaveLength(1);
    expect(sessionEndedNote.text()).toBe('Your session has ended. Please sign in again.');
  });

  it.each([[200, true], [503, true], [401, false]])('stays put when /auth/me answers %i and signed in is %s', async (status, signedIn) => {
    server(status);
    const logout = vi.fn();
    renderHook(() => useSessionEnd(signedIn, logout));
    await load();
    await settle();
    expect(logout).not.toHaveBeenCalled();
    expect(sessionEndedNote.text()).toBe('');
  });
});
