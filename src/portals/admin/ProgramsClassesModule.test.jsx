// Parent enrollment requests have no server record yet, so the Enrollment Requests tab and every way into it are hidden.
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ProgramsClassesModule from './ProgramsClassesModule';

const setActiveSubTab = vi.fn();
let activeSubTab = 'programs';
vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ currentView: 'programs', activeSubTab, setActiveSubTab }) }));
vi.mock('./programs/SportsProgramsPage', () => ({ default: () => <div>programs-stub</div> }));
vi.mock('./programs/TrainingBatchesPage', () => ({ default: () => <div>batches-stub</div> }));
vi.mock('./programs/ClassSchedulesPage', () => ({ default: () => <div>schedules-stub</div> }));

const src = (p) => readFileSync(resolve(process.cwd(), p), 'utf8');

afterEach(() => { cleanup(); activeSubTab = 'programs'; setActiveSubTab.mockClear(); });

describe('Programs & Classes: Enrollment Requests hidden', () => {
  it('has no tab bar (the sidebar switches pages) and no Enrollment Requests', () => {
    render(<ProgramsClassesModule />);
    for (const name of ['Programs', 'Training Batches', 'Class Schedules']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.queryByText('Enrollment Requests')).toBeNull();
  });

  it.each([
    ['batches', 'batches-stub', 'Training Batches'],
  ])('the sidebar choice "%s" opens its page and names it in the breadcrumb', (tab, stub, crumb) => {
    activeSubTab = tab;
    render(<ProgramsClassesModule />);
    expect(screen.getByText(stub)).toBeTruthy();
    expect(screen.getByText(crumb)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Programs & Classes' })).toBeTruthy();
  });

  it.each([
    ['schedules', 'schedules-stub'],
    ['programs', 'programs-stub'],
  ])('"%s" draws the header itself (with its own button), so it is not drawn twice', (tab, stub) => {
    activeSubTab = tab;
    render(<ProgramsClassesModule />);
    expect(screen.getByText(stub)).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull();
  });

  it('the header has no greeting, no "Dashboard" subtitle and no buttons that do nothing', () => {
    render(<ProgramsClassesModule />);
    expect(screen.queryByText('👋')).toBeNull();
    expect(screen.queryByText('Dashboard')).toBeNull();
    for (const title of ['Search', 'Upload', 'Calendar']) expect(screen.queryByTitle(title)).toBeNull();
  });

  it('shows no made-up notification count', () => {
    render(<ProgramsClassesModule />);
    expect(screen.queryByTitle('Notifications')).toBeNull();
    expect(screen.queryByText('17')).toBeNull();
  });

  it('a saved "enrollment_requests" tab opens Programs', () => {
    activeSubTab = 'enrollment_requests';
    render(<ProgramsClassesModule />);
    expect(screen.getByText('programs-stub')).toBeTruthy();
    expect(setActiveSubTab).toHaveBeenCalledWith('programs');
  });

  it('no menu or shortcut leads there', () => {
    for (const file of ['src/components/common/Sidebar.jsx', 'src/components/common/QuickAddFab.jsx', 'src/portals/admin/EnquiryManagement.jsx', 'src/portals/admin/programs/SportsProgramsPage.jsx']) {
      expect(src(file), file).not.toMatch(/'enrollment_requests'|Enrollment Requests|programEnrollmentRequests/);
    }
  });
});
