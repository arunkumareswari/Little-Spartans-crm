// Nothing that names a person (name, email, phone) is written to localStorage; old copies are wiped.
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CrmProvider, purgeStoredPersonalData, useCrm } from './CrmContext';

const USER = { id: '01a25108-5baa-7063-b241-32985d1de976', name: 'Priya Testuser', email: 'priya.testuser@example.test', phone: '+919811122233', role: 'admin' };
const everything = () => JSON.stringify(Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
const leaksPerson = (text) => /priya|testuser|example\.test|9811122233/i.test(text);

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('purgeStoredPersonalData', () => {
  it('removes the stores of older versions and keeps plain UI preferences', () => {
    localStorage.setItem('little_spartans_auth_user', JSON.stringify(USER));
    localStorage.setItem('little_spartans_is_logged_in', 'true');
    localStorage.setItem('little_spartans_crm_v6_clean', JSON.stringify({ userAccounts: [USER] }));
    localStorage.setItem('little_spartans_unified_journey_registry_v1', '[{"phone":"+919811122233"}]');
    localStorage.setItem('little_spartans_enquiry_activities_42', '[{"note":"called Priya"}]');
    localStorage.setItem('little_spartans_journey_activities_LS-1', '[]');
    localStorage.setItem(`maxr_motivational_viewed_2026-12-08_${USER.email}`, 'true');
    localStorage.setItem(`maxr_motivational_viewed_2026-12-09_${USER.id}`, 'true');
    localStorage.setItem('little_spartans_sidebar_pinned', 'true');

    purgeStoredPersonalData();

    expect(Object.keys(localStorage).sort()).toEqual([`maxr_motivational_viewed_2026-12-09_${USER.id}`, 'little_spartans_sidebar_pinned'].sort());
    expect(leaksPerson(everything())).toBe(false);
  });
});

describe('CrmProvider', () => {
  let crm;
  const Probe = () => {
    crm = useCrm();
    return null;
  };

  it('keeps the signed-in person and working data in memory only, and wipes them on logout', async () => {
    const replace = vi.fn();
    vi.stubGlobal('location', { ...window.location, search: '', replace });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 204, ok: true, json: async () => null }));
    render(<CrmProvider><Probe /></CrmProvider>);
    expect(crm.isLoggedIn).toBe(false);

    act(() => crm.login('admin', USER));
    expect(crm.isLoggedIn).toBe(true);
    expect(crm.currentUser.email).toBe(USER.email);
    expect(leaksPerson(everything())).toBe(false);

    await act(async () => {
      crm.logout();
    });
    expect(crm.isLoggedIn).toBe(false);
    expect(leaksPerson(everything())).toBe(false);
    expect(fetch).toHaveBeenCalledWith('/api/v1/auth/logout', expect.objectContaining({ method: 'POST' }));
    expect(replace).toHaveBeenCalledWith('/'); // full reload: no memory or query cache survives
  });

  it('does not reopen the welcome quote when a session is only restored', () => {
    render(<CrmProvider><Probe /></CrmProvider>);
    act(() => crm.login('admin', USER, { restored: true }));
    expect(crm.showMotivationalModal).toBe(false);
    act(() => crm.logout());
    act(() => crm.login('admin', USER));
    expect(crm.showMotivationalModal).toBe(true);
  });
});
