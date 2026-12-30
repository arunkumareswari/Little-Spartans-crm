// The Super Coach and Coach portal menus (flat lists): the sidebar draws them, and every page header takes
// its breadcrumb, icon and title from them.
import { BarChart2, Calendar, CalendarCheck, ClipboardCheck, Layers, MapPin, Package, PlayCircle, ShieldCheck, Shuffle, User, UserCheck, Users } from 'lucide-react';

export const SUPER_COACH_NAV = [
  { id: 'evaluations', label: 'Evaluation Review', icon: ShieldCheck },
  { id: 'locations', label: 'Multi-Location Hub', icon: MapPin },
  {
    id: 'coaches',
    label: 'Coach Management',
    icon: UserCheck,
    children: [
      { id: 'coaches_directory', label: 'Coaches', view: 'coaches', subTab: 'directory' },
      { id: 'coach_attendance', label: 'Coach Attendance', view: 'coaches', subTab: 'coach_calendar' },
      { id: 'coach_leave_requests', label: 'Coach Leave Requests', view: 'coaches', subTab: 'coach_leaves' },
    ],
  },
  { id: 'equipment', label: 'Equipment Management', icon: Package },
  { id: 'schedules', label: 'Class & Schedules', icon: Calendar },
  { id: 'demos', label: 'Demos', icon: PlayCircle },
  { id: 'attendance', label: 'Attendance & Progress', icon: CalendarCheck },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart2 },
];

export const COACH_NAV = [
  { id: 'batches', label: 'My Batches', icon: Layers },
  { id: 'attendance', label: 'My Attendance', icon: CalendarCheck },
  { id: 'kids_attendance', label: 'Kids Attendance', icon: Users },
  { id: 'compensation', label: 'Compensation Classes', icon: Shuffle },
  { id: 'evaluations', label: 'Evaluations', icon: ClipboardCheck },
  { id: 'equipment', label: 'Equipment Check', icon: Package },
  { id: 'profile', label: 'My Profile', icon: User },
];

export const PORTAL_NAV = {
  super_coach: { label: 'Super Coach Portal', items: SUPER_COACH_NAV },
  coach: { label: 'Coach Portal', items: COACH_NAV },
};

/** Whether a flat menu entry is the page now open (older view names included). */
export function isFlatNavActive(item, currentView, activeSubTab) {
  return (
    currentView === item.id ||
    (item.id === 'batches' && (currentView === 'batches' || currentView === 'classes' || currentView === 'schedule' || currentView === 'schedules')) ||
    (item.id === 'attendance' && (currentView === 'attendance' || currentView === 'attendance_leave' || currentView === 'leave_requests' || currentView === 'compensation_class' || currentView === 'leaves' || currentView === 'attendance_compensation')) ||
    (item.id === 'evaluations' && (currentView === 'evaluations' || currentView === 'child_evaluations' || currentView === 'evaluation_history' || currentView === 'returned_evaluations')) ||
    (item.id === 'child_evaluations' && currentView === 'evaluations') ||
    (item.id === 'programs' && (currentView === 'programs' || (currentView === 'programs_achievements' && activeSubTab === 'explore'))) ||
    (item.id === 'achievements' && (currentView === 'achievements' || currentView === 'progress' || currentView === 'children' || (currentView === 'programs_achievements' && activeSubTab !== 'explore') || currentView === 'learning_journey')) ||
    (item.id === 'communication' && (currentView === 'communication' || currentView === 'announcements')) ||
    (item.id === 'feedback' && currentView === 'feedback') ||
    (item.id === 'fees_payments' && (currentView === 'fees_payments' || currentView === 'payments')) ||
    (item.id === 'classes' && currentView === 'schedule') ||
    (item.id === 'leave_requests' && (currentView === 'leaves' || currentView === 'workspace' || currentView === 'leave_requests')) ||
    (item.id === 'compensation_class' && (currentView === 'compensation_class' || currentView === 'compensation')) ||
    (item.id === 'profile' && (currentView === 'profile' || currentView === 'workspace'))
  );
}

/** Whether a sub-page of a flat menu entry (Super Coach › Coach Management › …) is the page now open. */
export function isFlatNavChildActive(child, currentView, activeSubTab) {
  return currentView === child.view && (activeSubTab === child.subTab || (!activeSubTab && child.subTab === 'directory'));
}

/** The page now open in a Super Coach or Coach portal, or null (its dashboard, or a view outside the menu). */
export function findPortalNav(portal, currentView, activeSubTab) {
  const nav = PORTAL_NAV[portal];
  if (!nav) return null;
  const page = nav.items.find((item) => isFlatNavActive(item, currentView, activeSubTab));
  if (!page) return null;
  const child = (page.children || []).find((c) => isFlatNavChildActive(c, currentView, activeSubTab)) || null;
  return { portal: nav, page, child };
}
