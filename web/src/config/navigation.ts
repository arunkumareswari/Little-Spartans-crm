import {
  Award,
  BarChart3,
  Building2,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  Dumbbell,
  GraduationCap,
  Home,
  Inbox,
  LifeBuoy,
  type LucideIcon,
  Megaphone,
  Menu,
  MessageSquare,
  PlaneTakeoff,
  RefreshCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import type { Role } from '../features/auth/api';

export interface NavItem {
  /** Path relative to the role's base path ('' = home). */
  path: string;
  label: string;
  icon: LucideIcon;
  /** Short description shown on placeholder pages until the module is built. */
  summary: string;
  /** Requirement IDs from docs/requirements/02_business_analysis.md. */
  requirements: string[];
  /** Shown in the mobile bottom bar (max 5 per role). */
  bottomNav?: boolean;
}

export interface RoleNavigation {
  role: Role;
  basePath: string;
  label: string;
  items: NavItem[];
  /** Secondary items grouped under "Setup" / "More". */
  secondary: NavItem[];
}

/**
 * Admin navigation follows the real daily workflow (UX review §IA):
 * Today → Leads → Demos → Enrolments → Classes → Attendance → Comp & Breaks → Messages → Reports.
 */
const admin: RoleNavigation = {
  role: 'ADMIN',
  basePath: '/admin',
  label: 'Admin',
  items: [
    { path: '', label: 'Today', icon: Home, summary: 'What needs action today: priority enquiries, demos, expiring enrolments.', requirements: ['BI-01', 'BI-02', 'LEAD-06'] },
    { path: 'leads', label: 'Leads', icon: UserPlus, summary: 'All enquiries (website, Instagram, WhatsApp, phone) in one funnel.', requirements: ['LEAD-01', 'LEAD-03', 'LEAD-06', 'LEAD-07'] },
    { path: 'demos', label: 'Demos', icon: CalendarCheck, summary: 'Scheduled demos by centre, date and program; follow-ups.', requirements: ['DEMO-02', 'DEMO-03', 'DEMO-08', 'DEMO-09'] },
    { path: 'enrolments', label: 'Enrolments', icon: Users, summary: 'Kids and parents by program and location; Mark as Enrolled; renewals.', requirements: ['CUST-01', 'CUST-03', 'CUST-04', 'CUST-05', 'SESS-01'] },
    { path: 'classes', label: 'Classes', icon: Building2, summary: 'Centres, programs, batches and holidays.', requirements: ['CLS-01', 'CLS-02', 'CLS-03'] },
    { path: 'attendance', label: 'Attendance', icon: ClipboardCheck, summary: 'Session attendance with audited overrides.', requirements: ['SESS-04', 'PLAT-03'] },
    { path: 'comp-breaks', label: 'Comp & Breaks', icon: RefreshCcw, summary: 'Compensation class requests and break requests.', requirements: ['COMP-03', 'COMP-04', 'COMP-07', 'COMP-09'] },
    { path: 'messages', label: 'Messages', icon: MessageSquare, summary: 'Class events, announcements and WhatsApp templates.', requirements: ['MSG-02', 'MSG-03', 'MSG-05'] },
    { path: 'reports', label: 'Reports', icon: BarChart3, summary: 'Lead and customer statistics by location, age, centre and program.', requirements: ['BI-01', 'BI-02'] },
  ],
  secondary: [
    { path: 'setup/staff', label: 'Staff & accounts', icon: ShieldCheck, summary: 'Coach master data and staff accounts.', requirements: ['COACH-01', 'COACH-04'] },
    { path: 'setup/tickets', label: 'Tickets', icon: LifeBuoy, summary: 'Parent tickets and coach complaints.', requirements: ['FDBK-04'] },
    { path: 'setup/settings', label: 'Settings', icon: Settings, summary: 'Terms, Do’s & Don’ts and other documents people must accept.', requirements: ['CUST-06', 'MSG-05', 'PLAT-01'] },
  ],
};

const superCoach: RoleNavigation = {
  role: 'SUPER_COACH',
  basePath: '/super-coach',
  label: 'Super Coach',
  items: [
    { path: '', label: 'Today', icon: Home, summary: 'Sessions today, pending approvals and coach availability.', requirements: ['SESS-10'] },
    { path: 'scheduling', label: 'Scheduling', icon: CalendarRange, summary: 'Assign coaches to sessions (coaches on leave are hidden).', requirements: ['SESS-05', 'SESS-06', 'CLS-04'] },
    { path: 'coaches', label: 'Coaches', icon: Users, summary: 'Coach master list (no KYC/pay), ratings.', requirements: ['COACH-02', 'COACH-03'] },
    { path: 'leave', label: 'Leave', icon: PlaneTakeoff, summary: 'Initial approval of coach leave requests.', requirements: ['COACH-04'] },
    { path: 'approvals', label: 'Approvals', icon: ShieldCheck, summary: 'Milestones, session photos/videos and parent feedback to review.', requirements: ['PROG-02', 'CURR-07', 'FDBK-02'] },
    { path: 'training', label: 'Training', icon: GraduationCap, summary: 'Coach training, credits and levels.', requirements: ['TRN-01', 'TRN-02', 'TRN-04'] },
    { path: 'lesson-plans', label: 'Lesson plans', icon: CalendarDays, summary: 'Weekly lesson plans and quarterly focus sport.', requirements: ['CURR-01', 'CURR-02', 'CURR-06'] },
    { path: 'equipment', label: 'Equipment', icon: Dumbbell, summary: 'Equipment requests and stock by centre.', requirements: ['EQP-01', 'EQP-03'] },
    { path: 'reports', label: 'Reports', icon: BarChart3, summary: 'Session and coach attendance by date range.', requirements: ['SESS-10'] },
  ],
  secondary: [],
};

const coach: RoleNavigation = {
  role: 'COACH',
  basePath: '/coach',
  label: 'Coach',
  items: [
    { path: '', label: 'Today', icon: Home, summary: "Today's sessions with venue details.", requirements: ['SESS-07', 'SESS-08'], bottomNav: true },
    { path: 'attendance', label: 'Attendance', icon: ClipboardCheck, summary: 'Quick roll call. Demo and comp kids are highlighted at the top.', requirements: ['SESS-02', 'SESS-03', 'DEMO-05', 'DEMO-06', 'COMP-06'], bottomNav: true },
    { path: 'schedule', label: 'Schedule', icon: CalendarDays, summary: 'Weekly and monthly schedule across centres.', requirements: ['SESS-07', 'SESS-09'], bottomNav: true },
    { path: 'kids', label: 'Kids', icon: Award, summary: 'Milestones and observations after each session.', requirements: ['PROG-01'], bottomNav: true },
  ],
  secondary: [
    { path: 'leave', label: 'My leave', icon: PlaneTakeoff, summary: 'Apply for leave and track approval.', requirements: ['COACH-04'] },
    { path: 'training', label: 'Training & level', icon: GraduationCap, summary: 'Training plan, credits and level progress.', requirements: ['TRN-03', 'TRN-04'] },
    { path: 'equipment', label: 'Equipment', icon: Dumbbell, summary: 'Centre equipment and requests.', requirements: ['EQP-02', 'EQP-04'] },
    { path: 'dossier', label: 'Coach dossier', icon: Inbox, summary: 'Documents to read and acknowledge.', requirements: ['COACH-05', 'COACH-06'] },
    { path: 'complaints', label: 'Complaint box', icon: Megaphone, summary: 'Raise a complaint to a department.', requirements: ['FDBK-03'] },
  ],
};

const parent: RoleNavigation = {
  role: 'PARENT',
  basePath: '/parent',
  label: 'Parent',
  items: [
    { path: '', label: 'Home', icon: Home, summary: 'Your child at a glance: next session, attendance, re-enrolment date.', requirements: ['PRT-02', 'CUST-07'], bottomNav: true },
    { path: 'sessions', label: 'Sessions', icon: CalendarDays, summary: 'Session calendar, upcoming focus and attendance.', requirements: ['SESS-11', 'CURR-05'], bottomNav: true },
    { path: 'progress', label: 'Progress', icon: Sparkles, summary: 'Badges, milestones and progress journey.', requirements: ['PROG-03', 'PROG-04', 'PROG-05'], bottomNav: true },
    { path: 'comp-breaks', label: 'Comp & Breaks', icon: RefreshCcw, summary: 'Book compensation classes or request a break.', requirements: ['COMP-02', 'COMP-05', 'COMP-08'], bottomNav: true },
  ],
  secondary: [
    { path: 'updates', label: 'Updates', icon: Megaphone, summary: 'News about sessions, coaches and holidays.', requirements: ['MSG-04'] },
    { path: 'coaches', label: 'Our coaches', icon: Users, summary: "Profiles of your child's coaches.", requirements: ['PRT-03'] },
    { path: 'help', label: 'Help & feedback', icon: LifeBuoy, summary: 'Raise a ticket, give feedback, FAQs.', requirements: ['FDBK-02', 'FDBK-04', 'PRT-04'] },
  ],
};

export const NAVIGATION: Record<Role, RoleNavigation> = {
  ADMIN: admin,
  SUPER_COACH: superCoach,
  COACH: coach,
  PARENT: parent,
};

export const MORE_ICON = Menu;

export function homePathFor(role: Role): string {
  return NAVIGATION[role].basePath;
}

export function fullPath(nav: RoleNavigation, item: NavItem): string {
  return item.path ? `${nav.basePath}/${item.path}` : nav.basePath;
}
