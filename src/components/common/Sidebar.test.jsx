// Out-of-scope areas (payments, competitions, messaging) are hidden from the Admin portal for this delivery.
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import Sidebar from './Sidebar';

vi.mock('../../context/CrmContext', () => ({
  useCrm: () => ({
    currentPortal: 'admin', currentView: 'dashboard', setCurrentView: vi.fn(), activeSubTab: null, setActiveSubTab: vi.fn(),
    navigateTo: vi.fn(), sidebarOpen: true, setSidebarOpen: vi.fn(), logout: vi.fn(), resetAllData: vi.fn(),
    resetTermsAcceptanceForTesting: vi.fn(), addToast: vi.fn(), currentUser: { name: 'Admin User', role: 'admin' }, data: {},
  }),
}));

const src = (p) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('Admin navigation: out-of-scope areas hidden', () => {
  it('shows Fees & Payments, but no Communication or Sports & Events entries', () => {
    render(<Sidebar />);
    expect(screen.getAllByText('Fees & Payments').length).toBeGreaterThan(0);
    for (const label of ['Communication', 'Inbox', 'Broadcasts', 'Sports & Events']) {
      expect(screen.queryAllByText(label)).toHaveLength(0);
    }
  });

  it('has no Access Management section: staff logins and activity are under Settings', () => {
    render(<Sidebar />);
    expect(screen.queryAllByText('Access Management')).toHaveLength(0);
  });

  it('shows Settings as one entry: its tabs are on the page', () => {
    render(<Sidebar />);
    for (const label of ['Holidays', 'Staff Logins', 'Activity History']) expect(screen.queryAllByText(label)).toHaveLength(0);
  });

  it('keeps the in-scope areas', () => {
    render(<Sidebar />);
    for (const label of ['Kids', 'Coach Management', 'Programs & Classes', 'Equipment Management', 'Reports', 'Settings']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it('the admin router renders Fees & Payments but not the still-hidden modules (their views fall back to the dashboard)', () => {
    const app = src('src/App.jsx');
    expect(app).toContain('<FeesPaymentsModule');
    for (const mod of ['SportsEventsModule', 'CommunicationModule']) expect(app).not.toContain(`<${mod}`);
  });

  it('the dashboard has no shortcut into the Communication inbox', () => {
    expect(src('src/portals/admin/AdminDashboard.jsx')).not.toMatch(/setCurrentView\('communication'\)/);
  });
});
