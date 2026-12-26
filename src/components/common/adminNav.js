// The Admin portal menu: the sidebar draws it, and every page header takes its breadcrumb, icon and title from it.
import { BarChart2, Calendar, CalendarCheck, CreditCard, Package, Settings, ShieldCheck, Sparkles, Users } from 'lucide-react';

export const ADMIN_NAV = [
  {
    id: 'academy_management',
    label: 'Academy Management',
    icon: Sparkles,
    children: [
      { id: 'enquiries', label: 'Enquiries', view: 'enquiries' },
      { id: 'demos', label: 'Demo', view: 'demos' },
    ],
  },
  {
    id: 'kids_management',
    label: 'Kids',
    icon: Users,
    children: [
      { id: 'students', label: 'Kids', view: 'people', subTab: 'students' },
      { id: 'student_attendance', label: 'Kids Attendance', view: 'attendance_compensation', subTab: 'student_attendance' },
      { id: 'compensation_management', label: 'Compensation Classes', view: 'attendance_compensation', subTab: 'compensation_management' },
    ],
  },
  {
    id: 'coach_management',
    label: 'Coach Management',
    icon: CalendarCheck,
    children: [
      { id: 'coaches', label: 'Coaches', view: 'people', subTab: 'coaches' },
      { id: 'coach_attendance', label: 'Coach Attendance', view: 'attendance_compensation', subTab: 'coach_attendance' },
      { id: 'coach_leave_requests', label: 'Coach Leave Requests', view: 'attendance_compensation', subTab: 'coach_leaves' },
      { id: 'faculty_issues', label: 'Faculty Issues', view: 'attendance_compensation', subTab: 'faculty_issues' },
    ],
  },
  {
    id: 'programs',
    label: 'Programs & Classes',
    icon: Calendar,
    children: [
      { id: 'programs', label: 'Programs', view: 'programs', subTab: 'programs' },
      { id: 'batches', label: 'Training Batches', view: 'programs', subTab: 'batches' },
      { id: 'schedules', label: 'Class Schedule', view: 'programs', subTab: 'schedules' },
    ],
  },
  {
    id: 'fees_payments',
    label: 'Fees & Payments',
    icon: CreditCard,
    children: [
      { id: 'payments', label: 'Payments', view: 'fees_payments', subTab: 'payments' },
      { id: 'plans', label: 'Membership Plans', view: 'fees_payments', subTab: 'plans' },
      { id: 'offers', label: 'Offers', view: 'fees_payments', subTab: 'offers' },
      { id: 'gateway', label: 'Payments Features', view: 'fees_payments', subTab: 'gateway' },
    ],
  },
  // Communication is out of scope for this delivery (messaging comes last), so it stays hidden.
  {
    id: 'equipment',
    label: 'Equipment Management',
    icon: Package,
    children: [
      { id: 'inventory', label: 'Location Inventory', view: 'equipment', subTab: 'inventory' },
      { id: 'reports', label: 'Condition Reports', view: 'equipment', subTab: 'reports' },
    ],
  },
  {
    id: 'access_management',
    label: 'Access Management',
    icon: ShieldCheck,
    // One menu line: the page has these as its own tabs. `children` still names them for the page header.
    single: true,
    children: [
      { id: 'overview', label: 'Access Overview', view: 'access_management', subTab: 'overview' },
      { id: 'accounts', label: 'Staff Logins', view: 'access_management', subTab: 'accounts' },
      { id: 'permissions', label: 'Roles & Permissions', view: 'access_management', subTab: 'permissions' },
      { id: 'activity', label: 'Activity History', view: 'access_management', subTab: 'activity' },
    ],
  },
  {
    id: 'reports_settings',
    label: 'Reports',
    icon: BarChart2,
    children: [
      { id: 'analytics', label: 'Academy Analytics', view: 'reports_settings', subTab: 'analytics' },
      { id: 'export', label: 'Raw Data Export', view: 'reports_settings', subTab: 'export' },
      { id: 'backup', label: 'Backup & Recovery', view: 'reports_settings', subTab: 'backup' },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    children: [
      { id: 'academy_settings', label: 'Academy Settings', view: 'settings', subTab: 'academy' },
      { id: 'brand_identity', label: 'Brand & Identity', view: 'settings', subTab: 'brand' },
      { id: 'center_management', label: 'Center Management', view: 'settings', subTab: 'centers' },
      { id: 'academic_calendar', label: 'Academic Calendar', view: 'settings', subTab: 'calendar' },
      { id: 'terms_conditions', label: 'Terms & Conditions', view: 'settings', subTab: 'terms' },
      { id: 'settings_audit', label: 'Settings Audit Log', view: 'settings', subTab: 'audit' },
    ],
  },
];

/** Sub-tab names a page uses for itself that differ from its menu entry (the Attendance page calls Coach Leave Requests "leave_requests"). */
const SUBTAB_ALIASES = { leave_requests: 'coach_leaves', student_leaves: 'coach_leaves', student_compensation: 'compensation_management', users: 'accounts' };

/** Whether a menu entry is the page now open (aliases of older view names included). */
export function isNavChildActive(child, currentView, subTab) {
  const activeSubTab = SUBTAB_ALIASES[subTab] || subTab;
  // People Management: Kids (students), Parents, Coaches
  if (child.view === 'people' || ['students', 'parents', 'coaches', 'kids'].includes(child.id)) {
    if (['people', 'students', 'parents', 'coaches', 'kids'].includes(currentView)) {
      if (child.id === 'students' || child.subTab === 'students') {
        return (
          currentView === 'students' ||
          currentView === 'kids' ||
          (currentView === 'people' && (!activeSubTab || activeSubTab === 'students'))
        );
      }
      if (child.id === 'parents' || child.subTab === 'parents') {
        return currentView === 'parents' || (currentView === 'people' && activeSubTab === 'parents');
      }
      if (child.id === 'coaches' || child.subTab === 'coaches') {
        return currentView === 'coaches' || (currentView === 'people' && activeSubTab === 'coaches');
      }
    }
  }
  if (child.view === 'programs' && ['batches', 'schedules'].includes(currentView)) {
    return (child.subTab || child.id) === currentView;
  }
  if (child.view === 'attendance_compensation' && ['student_attendance', 'coach_attendance', 'leave_requests', 'compensation_management', 'coach_leaves', 'student_compensation', 'faculty_issues'].includes(currentView)) {
    return (child.subTab || child.id) === currentView;
  }
  if (child.view === 'settings' || child.view === 'terms_policies') {
    if (['settings', 'academy_settings', 'terms_policies', 'terms', 'policies'].includes(currentView)) {
      if (child.subTab === 'terms' && ['terms', 'dos_donts', 'acceptances'].includes(activeSubTab)) {
        return true;
      }
      if (child.subTab === 'academy' && (!activeSubTab || activeSubTab === 'academy' || activeSubTab === 'settings')) {
        return true;
      }
      return activeSubTab === child.subTab;
    }
    return false;
  }
  if (child.view !== currentView) return false;
  if (child.subTab) {
    if (child.view === 'people' && !activeSubTab) return child.subTab === 'students';
    if (child.view === 'programs' && !activeSubTab) return child.subTab === 'programs';
    if (child.view === 'attendance_compensation' && !activeSubTab) return child.subTab === 'student_attendance';
    if (child.view === 'fees_payments' && !activeSubTab) return child.subTab === 'payments';
    if (child.view === 'equipment' && !activeSubTab) return child.subTab === 'inventory';
    if (child.view === 'access_management' && !activeSubTab) return child.subTab === 'overview';
    if (child.view === 'communication' && !activeSubTab) return child.subTab === 'inbox';
    if (child.view === 'reports_settings' && !activeSubTab) return child.subTab === 'analytics';
    return activeSubTab === child.subTab;
  }
  return true;
}

/** The section and page now open, or null (the dashboard, or a view outside the menu). */
export function findActiveNav(currentView, activeSubTab) {
  for (const group of ADMIN_NAV) {
    const page = group.children.find((child) => isNavChildActive(child, currentView, activeSubTab));
    if (page) return { group, page };
  }
  return null;
}
