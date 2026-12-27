// A deep link (?view=...) must keep its screen, also under React StrictMode, which runs effects twice on mount.
import { StrictMode } from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CrmProvider, useCrm } from './CrmContext';

let crm;
const Probe = () => {
  crm = useCrm();
  return null;
};

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, '', '/?view=people');
});
afterEach(() => window.history.replaceState({}, '', '/'));

describe('portal and screen', () => {
  it('keeps the deep-linked screen on load under StrictMode', () => {
    render(<StrictMode><CrmProvider><Probe /></CrmProvider></StrictMode>);
    expect(crm.currentView).toBe('people');
    expect(window.location.search).toBe('?view=people');
  });

  it('keeps the screen when a session is restored for the same portal', () => {
    render(<StrictMode><CrmProvider><Probe /></CrmProvider></StrictMode>);
    act(() => crm.login('admin', { id: 'u1', name: 'A', role: 'admin' }, { restored: true }));
    expect(crm.currentView).toBe('people');
  });

  it('still opens the dashboard when the portal really changes', () => {
    render(<StrictMode><CrmProvider><Probe /></CrmProvider></StrictMode>);
    act(() => crm.setCurrentPortal('super_coach'));
    expect(crm.currentView).toBe('dashboard');
  });

  it('another screen closes the open kid profile, and Back shows the screen the address names', () => {
    window.history.replaceState({}, '', '/?view=people&subTab=students&kid=LS-KID-26001');
    render(<StrictMode><CrmProvider><Probe /></CrmProvider></StrictMode>);
    act(() => crm.setCurrentView('payments'));
    expect(window.location.search).not.toContain('kid=');
    window.history.replaceState({}, '', '/?view=people&subTab=students');
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(crm.currentView).toBe('people');
  });
});
