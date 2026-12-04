// Clean Configuration for Little Spartans Sports Academy CRM
// All dummy student, coach, parent, enquiry, demo, payment, schedule, attendance, and notification records removed
// Operational records start at zero and are entered/managed dynamically through CRM portals.

import {
  TERMS_AND_CONDITIONS_DOC,
  PARENT_DOS_AND_DONTS_DOC,
} from './termsAndPoliciesContent';

export const initialAcademyData = {
  // Official Academy Details & Identity (Little Spartans Sports Academy)
  academy: {
    name: "Little Spartans Sports Academy",
    tagline: "Empowering Young Champions Through Sports & Discipline",
    phone: "+91 98765 43210",
    email: "contact@littlespartans.co.in",
    website: "https://www.littlespartans.co.in",
    centers: ["KK NAGAR", "KILPAUK", "MAHALINGAPURAM", "ANNA NAGAR", "KOLATHUR"],
    academicYear: "2026-2027"
  },

  // Official Sports Curriculum Catalog
  programs: [],

  // Operational Data: All start clean with ZERO dummy records
  classes: [],
  coaches: [],
  students: [],
  parents: [],
  enquiries: [],
  demos: [],
  payments: [],
  competitions: [],
  leaveRequests: [],
  coachLeaveRequests: [],
  feedback: [],
  certificates: [],
  supportTickets: [],
  followups: [],
  announcements: [],
  conversations: [],
  broadcasts: [],
  scheduledMessages: [],
  feeStructures: [],
  studentFeeAssignments: [],
  compensationRequests: [],
  compensationSlots: [],
  studentLeaveRequests: [],
  compensationHistory: [],
  coachCompensationClasses: [],
  coachReplacements: [],
  backups: [],
  termsAcceptances: [],
  classSchedules: [],
  attendanceRecords: [],
  coachAttendanceRecords: [],
  notifications: [],
  superCoaches: [],
  equipment: [],
  equipmentReports: [],

  // Communication message templates (Legitimate system templates)
  messageTemplates: [
    {
      id: "TPL-1",
      title: "Welcome to Little Spartans",
      category: "Onboarding",
      subject: "Welcome to Little Spartans Sports Academy!",
      body: "Dear Parent, welcome to Little Spartans Sports Academy! We are excited to embark on this athletic journey with your child."
    },
    {
      id: "TPL-2",
      title: "Monthly Fee Reminder",
      category: "Billing",
      subject: "Tuition Fee Reminder - Little Spartans",
      body: "Dear Parent, this is a gentle reminder that the training fee for the upcoming month is due."
    },
    {
      id: "TPL-3",
      title: "Class Rescheduling Alert",
      category: "Scheduling",
      subject: "Session Update - Little Spartans Academy",
      body: "Dear Parent, please note that the upcoming training session has been rescheduled. Please check your timetable."
    }
  ],

  // Master Root Super Admin & Primary Role Accounts
  userAccounts: [],

  // Registered Academy Centers (Chennai)
  locations: [],

  // Academic Calendar & Terms Governance
  academicCalendar: {
    academicYear: "2026-2027",
    terms: [],
    holidays: []
  },

  // Settings & Configuration Audit Trail
  settingsAuditLogs: [],

  // Terms & Conditions and Parent Conduct Guidelines Governance
  termsDocument: TERMS_AND_CONDITIONS_DOC,
  dosDontsDocument: PARENT_DOS_AND_DONTS_DOC,
  evaluations: [],
};
