// The shared Admin page header: breadcrumb, icon, title and line come from the sidebar menu, so every page matches it.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PageHeader from './PageHeader';
import { ADMIN_NAV, findActiveNav } from './adminNav';
import { PORTAL_NAV, findPortalNav } from './portalNav';

let nav = { currentView: 'dashboard', activeSubTab: null };
vi.mock('../../context/CrmContext', () => ({ useCrm: () => nav }));

afterEach(cleanup);

const crumbs = () => screen.getByRole('navigation', { name: 'Breadcrumb' }).textContent;

describe('PageHeader', () => {
  it.each([
    ['people', 'students', 'Kids', 'Kids'],
    ['attendance_compensation', 'student_attendance', 'Kids', 'Kids Attendance'],
    ['attendance_compensation', 'compensation_management', 'Kids', 'Compensation Classes'],
    ['people', 'coaches', 'Coach Management', 'Coaches'],
    ['attendance_compensation', 'coach_leaves', 'Coach Management', 'Coach Leave Requests'],
    ['attendance_compensation', 'leave_requests', 'Coach Management', 'Coach Leave Requests'], // the name the Attendance page settles on
    ['programs', 'batches', 'Programs & Classes', 'Training Batches'],
    ['fees_payments', 'offers', 'Fees & Payments', 'Offers'],
    ['access_management', 'permissions', 'Access Management', 'Roles & Permissions'],
    ['settings', 'centers', 'Settings', 'Center Management'],
  ])('%s / %s → ZenConnect › %s › %s', (currentView, activeSubTab, section, page) => {
    nav = { currentView, activeSubTab };
    render(<PageHeader />);
    expect(crumbs()).toBe(`ZenConnect${section}${page}`);
    expect(screen.getByRole('heading', { level: 1, name: section })).toBeTruthy();
    expect(screen.getByText(page, { selector: '[aria-current="page"]' })).toBeTruthy();
  });

  it('has no description line under the title', () => {
    nav = { currentPortal: 'admin', currentView: 'people', activeSubTab: 'coaches' };
    const { container } = render(<PageHeader />);
    expect(container.querySelector('h1').parentElement.querySelectorAll('p')).toHaveLength(0);
    expect(screen.queryByText(/their attendance, leave and issues/)).toBeNull();
  });

  it('shows the page’s own buttons on the right', () => {
    nav = { currentView: 'enquiries', activeSubTab: null };
    render(<PageHeader actions={<button type="button">New Admission</button>} />);
    expect(crumbs()).toBe('ZenConnectAcademy ManagementEnquiries');
    expect(screen.getByRole('button', { name: 'New Admission' })).toBeTruthy();
  });

  it('every page is found from its own menu entry', () => {
    for (const group of ADMIN_NAV) {
      for (const page of group.children) {
        expect(findActiveNav(page.view, page.subTab || null)?.page.id, page.id).toBe(page.id);
      }
    }
  });

  it.each([
    ['super_coach', 'schedules', 'Super Coach Portal', 'Class & Schedules'],
    ['super_coach', 'reports', 'Super Coach Portal', 'Reports & Analytics'],
    ['coach', 'batches', 'Coach Portal', 'My Batches'],
    ['coach', 'leave_requests', 'Coach Portal', 'My Attendance'],
    ['coach', 'child_evaluations', 'Coach Portal', 'Evaluations'],
  ])('%s portal, %s → ZenConnect › %s › %s, titled by the page', (currentPortal, currentView, portal, page) => {
    nav = { currentPortal, currentView, activeSubTab: null };
    render(<PageHeader />);
    expect(crumbs()).toBe(`ZenConnect${portal}${page}`);
    expect(screen.getByRole('heading', { level: 1, name: page })).toBeTruthy();
  });

  it.each([
    ['directory', 'Coaches'],
    ['coach_calendar', 'Coach Attendance'],
    ['coach_leaves', 'Coach Leave Requests'],
  ])('Super Coach › Coach Management › %s has three crumbs', (activeSubTab, page) => {
    nav = { currentPortal: 'super_coach', currentView: 'coaches', activeSubTab };
    render(<PageHeader />);
    expect(crumbs()).toBe(`ZenConnectSuper Coach PortalCoach Management${page}`);
    expect(screen.getByRole('heading', { level: 1, name: 'Coach Management' })).toBeTruthy();
  });

  it('every Super Coach and Coach menu page is found from its own entry', () => {
    for (const [portal, { items }] of Object.entries(PORTAL_NAV)) {
      for (const item of items) {
        expect(findPortalNav(portal, item.id, null)?.page.id, `${portal}/${item.id}`).toBe(item.id);
      }
    }
  });

  it('a page reached without its own menu entry names itself after its portal', () => {
    nav = { currentPortal: 'coach', currentView: 'compensation', activeSubTab: null };
    render(<PageHeader title="Compensation Classes" />);
    expect(crumbs()).toBe('ZenConnectCoach PortalCompensation Classes');
    expect(screen.getByRole('heading', { level: 1, name: 'Compensation Classes' })).toBeTruthy();
  });

  it('a view outside the menu uses the title it is given', () => {
    nav = { currentView: 'somewhere_else', activeSubTab: null };
    render(<PageHeader title="Evaluations" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Evaluations' })).toBeTruthy();
  });
});
