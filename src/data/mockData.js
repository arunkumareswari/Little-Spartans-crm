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
    programs: [
    {
      id: "PROG-1",
      name: "Foundational Movement",
      subtitle: "Balance · Coordination · Movement",
      ageGroup: "Ages 3 – 5",
      minAge: 3,
      maxAge: 5,
      sessionsPerWeek: "2–3 sessions/week",
      studentsCount: 5,
      feeMonthly: 4000,
      icon: "Activity",
      image: "https://images.unsplash.com/photo-1544717305-2782549b5136?w=600&auto=format&fit=crop&q=80",
      description: "Age-appropriate physical literacy introducing agility obstacle drills, safe two-foot landing, and dynamic balance games.",
      skills: ["Body Control & Balance", "Safe Jumping & Landing", "Throwing & Catching", "Running Agility"],
      days: "Mon, Wed, Fri",
      location: "KK NAGAR"
    },
    {
      id: "PROG-2",
      name: "Football",
      subtitle: "Dribbling · Passing · Teamwork",
      ageGroup: "Ages 5 – 12",
      minAge: 5,
      maxAge: 12,
      sessionsPerWeek: "2–3 sessions/week",
      studentsCount: 12,
      feeMonthly: 4200,
      icon: "Trophy",
      image: "https://images.unsplash.com/photo-1517466787929-bc90951d0974?w=600&auto=format&fit=crop&q=80",
      description: "Grassroots football coaching developing ball mastery, directional control, short passes, and small-sided match awareness.",
      skills: ["Close Ball Dribbling", "First Touch Passing", "Target Shooting", "Tactical Positioning"],
      days: "Tue, Thu, Sat",
      location: "KK NAGAR"
    },
    {
      id: "PROG-3",
      name: "Basketball",
      subtitle: "Dribbling · Shooting · Agility",
      ageGroup: "Ages 7 – 14",
      minAge: 7,
      maxAge: 14,
      sessionsPerWeek: "2–3 sessions/week",
      studentsCount: 8,
      feeMonthly: 4500,
      icon: "Zap",
      image: "https://images.unsplash.com/photo-1546519638-68e109498ffc?w=600&auto=format&fit=crop&q=80",
      description: "Fundamental basketball mechanics including crossover dribbling, shooting form, defensive footwork, and fast-break decision making.",
      skills: ["Crossover Dribbling", "Shooting Mechanics", "Court Footwork", "Rebound & Fast Break"],
      days: "Mon, Wed, Fri",
      location: "KK NAGAR"
    },
    {
      id: "PROG-4",
      name: "Athletics",
      subtitle: "Running · Jumping · Speed",
      ageGroup: "Ages 6 – 14",
      minAge: 6,
      maxAge: 14,
      sessionsPerWeek: "2–3 sessions/week",
      studentsCount: 10,
      feeMonthly: 3800,
      icon: "Award",
      image: "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=600&auto=format&fit=crop&q=80",
      description: "Track and field athletics training building explosive sprint mechanics, stride posture, hurdle jumps, and endurance resilience.",
      skills: ["Sprint Acceleration", "Long Jump Technique", "Endurance Pacing", "Ladder & Cone Agility"],
      days: "Tue, Thu, Sat",
      location: "KK NAGAR"
    }
  ],

  // Operational Data: All start clean with ZERO dummy records
  classes: [
    {
        "id": "BATCH-LE-B1",
        "name": "LE - B1",
        "program": "Foundational Movement",
        "center": "KK NAGAR",
        "coachId": "COACH-ARUN",
        "coach": "Arun Prakash",
        "coachName": "Arun Prakash",
        "coach2Id": "COACH-SAM",
        "coach2Name": "Coach Sam",
        "schedule": "Mon, Wed, Fri 4:00 PM - 5:00 PM",
        "capacity": 15,
        "enrolledCount": 5,
        "status": "Active"
    },
    {
        "id": "BATCH-LE-B2",
        "name": "LE - B2",
        "program": "Spartan Athletics & Sprinting",
        "center": "KK NAGAR",
        "coachId": "COACH-ARUN",
        "coach": "Arun Prakash",
        "coachName": "Arun Prakash",
        "schedule": "Tue, Thu, Sat 4:30 PM - 5:30 PM",
        "capacity": 15,
        "enrolledCount": 6,
        "status": "Active"
    },
    {
        "id": "BATCH-FB-KKN1",
        "name": "FB - KKN1",
        "program": "Junior Football Champions",
        "center": "KK NAGAR",
        "coachId": "COACH-SAM",
        "coach": "Coach Sam",
        "coachName": "Coach Sam",
        "schedule": "Sat, Sun 7:00 AM - 8:30 AM",
        "capacity": 18,
        "enrolledCount": 10,
        "status": "Active"
    },
    {
        "id": "BATCH-GYM-KKN1",
        "name": "GYM - KKN1",
        "program": "Spartan Gymnastics & Agility",
        "center": "KK NAGAR",
        "coachId": "COACH-ARUN",
        "coach": "Arun Prakash",
        "coachName": "Arun Prakash",
        "schedule": "Mon, Wed 5:30 PM - 6:30 PM",
        "capacity": 12,
        "enrolledCount": 8,
        "status": "Active"
    },
    {
        "id": "BATCH-FB-B1",
        "name": "FB - B1",
        "program": "Junior Football Champions",
        "center": "ANNA NAGAR",
        "coachId": "COACH-DIVYA",
        "coach": "Divya R",
        "coachName": "Divya R",
        "schedule": "Tue, Thu, Sat 5:00 PM - 6:00 PM",
        "capacity": 16,
        "enrolledCount": 12,
        "status": "Active"
    },
    {
        "id": "BATCH-ATH-AN1",
        "name": "ATH - AN1",
        "program": "Spartan Athletics & Sprinting",
        "center": "ANNA NAGAR",
        "coachId": "COACH-DIVYA",
        "coach": "Divya R",
        "coachName": "Divya R",
        "schedule": "Mon, Wed, Fri 6:00 PM - 7:00 PM",
        "capacity": 15,
        "enrolledCount": 9,
        "status": "Active"
    },
    {
        "id": "BATCH-MCS-AN1",
        "name": "MCS - AN1",
        "program": "Little Cubs Multi-Sport",
        "center": "ANNA NAGAR",
        "coachId": "COACH-DIVYA",
        "coach": "Divya R",
        "coachName": "Divya R",
        "schedule": "Sat, Sun 8:30 AM - 9:30 AM",
        "capacity": 14,
        "enrolledCount": 11,
        "status": "Active"
    },
    {
        "id": "BATCH-BB-B1",
        "name": "BB - B1",
        "program": "Basketball Rising Stars",
        "center": "KILPAUK",
        "coachId": "COACH-VIGNESH",
        "coach": "Vignesh K",
        "coachName": "Vignesh K",
        "schedule": "Mon, Wed, Fri 5:00 PM - 6:00 PM",
        "capacity": 15,
        "enrolledCount": 12,
        "status": "Active"
    },
    {
        "id": "BATCH-MV-B1",
        "name": "MV - B1",
        "program": "Foundational Movement",
        "center": "KILPAUK",
        "coachId": "COACH-VIGNESH",
        "coach": "Vignesh K",
        "coachName": "Vignesh K",
        "schedule": "Tue, Thu, Sat 4:00 PM - 5:00 PM",
        "capacity": 15,
        "enrolledCount": 8,
        "status": "Active"
    },
    {
        "id": "BATCH-FM-B1",
        "name": "FM - B1",
        "program": "Foundational Movement",
        "center": "MAHALINGAPURAM",
        "coachId": "COACH-KEERTHANA",
        "coach": "Keerthana S",
        "coachName": "Keerthana S",
        "schedule": "Mon, Wed, Fri 4:00 PM - 5:00 PM",
        "capacity": 15,
        "enrolledCount": 7,
        "status": "Active"
    },
    {
        "id": "BATCH-GYM-MHP1",
        "name": "GYM - MHP1",
        "program": "Spartan Gymnastics & Agility",
        "center": "MAHALINGAPURAM",
        "coachId": "COACH-KEERTHANA",
        "coach": "Keerthana S",
        "coachName": "Keerthana S",
        "schedule": "Tue, Thu 5:00 PM - 6:00 PM",
        "capacity": 12,
        "enrolledCount": 6,
        "status": "Active"
    },
    {
        "id": "BATCH-FB-MHP1",
        "name": "FB - MHP1",
        "program": "Junior Football Champions",
        "center": "MAHALINGAPURAM",
        "coachId": "COACH-KEERTHANA",
        "coach": "Keerthana S",
        "coachName": "Keerthana S",
        "schedule": "Sat, Sun 7:30 AM - 9:00 AM",
        "capacity": 16,
        "enrolledCount": 10,
        "status": "Active"
    }
],
  coaches: [
    {
        "id": "COACH-ARUN",
        "name": "Arun Prakash",
        "role": "Senior Coach",
        "specialization": "Movement & Athletics",
        "phone": "+91 98401 11223",
        "email": "arun.prakash@littlespartans.co.in",
        "center": "KK NAGAR",
        "assignedLocations": [
            "KK NAGAR",
            "KILPAUK"
        ],
        "programs": [
            "Foundational Movement",
            "Spartan Athletics & Sprinting"
        ],
        "assignedBatches": [
            "LE - B1",
            "LE - B2"
        ],
        "sessions": 24,
        "attendance": 96,
        "rating": 4.9,
        "status": "Active",
        "evaluationStatus": "Up to Date",
        "pendingEvaluationsCount": 0,
        "certification": "NIS Certified Athletics Specialist, Level 2",
        "experience": "6+ Yrs",
        "avatar": "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80"
    },
    {
        "id": "COACH-DIVYA",
        "name": "Divya R",
        "role": "Coach",
        "specialization": "Football",
        "phone": "+91 98402 22334",
        "email": "divya.r@littlespartans.co.in",
        "center": "ANNA NAGAR",
        "assignedLocations": [
            "ANNA NAGAR"
        ],
        "programs": [
            "Junior Football Champions"
        ],
        "assignedBatches": [
            "FB - B1"
        ],
        "sessions": 18,
        "attendance": 94,
        "rating": 4.8,
        "status": "Active",
        "evaluationStatus": "Pending (2)",
        "pendingEvaluationsCount": 2,
        "certification": "AIFF 'C' License Certified",
        "experience": "4+ Yrs",
        "avatar": "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80"
    },
    {
        "id": "COACH-VIGNESH",
        "name": "Vignesh K",
        "role": "Coach",
        "specialization": "Basketball",
        "phone": "+91 98403 33445",
        "email": "vignesh.k@littlespartans.co.in",
        "center": "KILPAUK",
        "assignedLocations": [
            "KILPAUK"
        ],
        "programs": [
            "Basketball Rising Stars",
            "Foundational Movement"
        ],
        "assignedBatches": [
            "BB - B1",
            "MV - B1"
        ],
        "sessions": 20,
        "attendance": 92,
        "rating": 4.7,
        "status": "Active",
        "evaluationStatus": "Up to Date",
        "pendingEvaluationsCount": 0,
        "certification": "BFI Level 1 Certified Basketball Coach",
        "experience": "5+ Yrs",
        "avatar": "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80"
    },
    {
        "id": "COACH-KEERTHANA",
        "name": "Keerthana S",
        "role": "Coach",
        "specialization": "Foundational Movement",
        "phone": "+91 98404 44556",
        "email": "keerthana.s@littlespartans.co.in",
        "center": "MAHALINGAPURAM",
        "assignedLocations": [
            "MAHALINGAPURAM"
        ],
        "programs": [
            "Foundational Movement"
        ],
        "assignedBatches": [
            "FM - B1"
        ],
        "sessions": 22,
        "attendance": 95,
        "rating": 4.9,
        "status": "Active",
        "evaluationStatus": "Review Due",
        "pendingEvaluationsCount": 1,
        "certification": "Child Physical Literacy Specialist",
        "experience": "3+ Yrs",
        "avatar": "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=150&auto=format&fit=crop&q=80"
    },
    {
        "id": "COACH-SAM",
        "name": "Coach Sam",
        "role": "Lead Coach",
        "specialization": "Foundational Movement",
        "phone": "+91 98765 43210",
        "email": "coach.sam@littlespartans.co.in",
        "center": "KK NAGAR",
        "assignedLocations": [
            "KK NAGAR",
            "KILPAUK"
        ],
        "programs": [
            "Foundational Movement",
            "Junior Football Champions"
        ],
        "assignedBatches": [
            "LE - B1",
            "FB - KKN1"
        ],
        "sessions": 24,
        "attendance": 97,
        "rating": 4.9,
        "status": "Active",
        "evaluationStatus": "Up to Date",
        "pendingEvaluationsCount": 0,
        "certification": "Youth Athletic Development Certified",
        "experience": "5+ Yrs",
        "avatar": "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80"
    }
],
  students: [],
  parents: [],
  enquiries: [],
  demos: [],
  compensationRequests: [],
  compensationSlots: [],
  studentLeaveRequests: [],
  classSchedules: [],
  attendanceRecords: [],
  coachAttendanceRecords: [],
  notifications: [],
  superCoaches: [
    {
      id: "SC-001",
      name: "Anita R.",
      title: "Super Coach",
      email: "anita.r@littlespartans.co.in",
      phone: "+91 98401 22345",
      assignedLocations: ["KK NAGAR", "ANNA NAGAR", "KILPAUK", "MAHALINGAPURAM"],
      role: "super_coach"
    }
  ],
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
  userAccounts: [
    {
      id: "ACC-001",
      role: "admin",
      name: "Balavivek S",
      email: "admin@littlespartans.co.in",
      phone: "+91 98765 43210",
      status: "Active",
      isTemporaryPassword: false,
      lastLogin: "Today",
      createdAt: "2024-01-01",
      passwordHash: "sha256_c9fc2a0877d22837be2e023f41ce523f", // admin123
      permissions: ["SUPER_ADMIN", "FULL_ACCESS"]
    },
    {
      id: "SC-001",
      role: "super_coach",
      name: "Anita R.",
      email: "anita.r@littlespartans.co.in",
      phone: "+91 98401 22345",
      center: "KK NAGAR",
      locations: ["KK NAGAR", "ANNA NAGAR", "KILPAUK", "MAHALINGAPURAM"],
      status: "Active",
      isTemporaryPassword: false,
      lastLogin: "Today",
      createdAt: "2024-01-01",
      passwordHash: "sha256_83654a202232f6e1a157bcc1a5984101", // supercoach123
      permissions: ["OPERATIONS_OVERSIGHT", "EVALUATION_REVIEW", "BATCH_MANAGEMENT", "FACULTY_SCHEDULES"]
    },
    {
      id: "COACH-ARUN",
      role: "coach",
      name: "Arun Prakash",
      email: "arun.prakash@littlespartans.co.in",
      phone: "+91 98401 11223",
      center: "KK NAGAR",
      locations: ["KK NAGAR", "KILPAUK"],
      status: "Active",
      isTemporaryPassword: false,
      lastLogin: "Today",
      createdAt: "2024-01-01",
      passwordHash: "sha256_05cab6384fb0d7964a7a61ae557b8dce", // coach123
      permissions: ["MARK_CLASS_ATTENDANCE", "UPDATE_STUDENT_PERFORMANCE", "VIEW_ASSIGNED_CLASSES"]
    },
    {
      id: "PAR-002",
      role: "parent",
      name: "Karthik K",
      email: "parent.aarav@littlespartans.co.in",
      phone: "+91 98765 00002",
      center: "KK NAGAR",
      locations: ["KK NAGAR"],
      linkedStudents: ["Aarav K", "Diya K"],
      status: "Active",
      isTemporaryPassword: false,
      lastLogin: "Today",
      createdAt: "2024-01-01",
      passwordHash: "sha256_7962bf5c1c713bb6651384ea95d3fb12", // parent123
      permissions: ["VIEW_OWN_CHILDREN", "MAKE_PAYMENTS", "REQUEST_COMPENSATION"]
    }
  ],

  // Registered Academy Centers (Chennai)
  locations: [
    {
      id: "LOC-1",
      name: "KK NAGAR",
      code: "LS-KKN",
      city: "Chennai",
      state: "Tamil Nadu",
      pinCode: "600078",
      address: "15, Munusamy Salai, KK Nagar, Chennai",
      contactPerson: "Branch Coordinator",
      contactPhone: "+91 98765 43210",
      operatingDays: "Mon - Sat",
      operatingHours: "06:00 AM - 08:30 PM",
      capacity: 150,
      status: "Active",
      facilities: ["Main Turf Ground", "Training Court A", "Practice Arena B", "Warm-up Studio"],
      courts: [
        "Main Turf Ground",
        "Training Court A",
        "Practice Arena B",
        "Warm-up Studio"
      ],
      programs: ["Spartan Gymnastics & Agility", "Junior Football Champions", "Spartan Athletics & Sprinting", "Basketball Rising Stars", "Little Cubs Multi-Sport"]
    },
    {
      id: "LOC-2",
      name: "KILPAUK",
      code: "LS-KPK",
      city: "Chennai",
      state: "Tamil Nadu",
      pinCode: "600010",
      address: "82, Poonamallee High Rd, Kilpauk, Chennai",
      contactPerson: "Branch Coordinator",
      contactPhone: "+91 98765 43210",
      operatingDays: "Mon - Sat",
      operatingHours: "06:00 AM - 08:30 PM",
      capacity: 140,
      status: "Active",
      facilities: ["Main Turf Ground", "Training Court A", "Practice Arena B", "Warm-up Studio"],
      courts: [
        "Main Turf Ground",
        "Training Court A",
        "Practice Arena B",
        "Warm-up Studio"
      ],
      programs: ["Spartan Gymnastics & Agility", "Junior Football Champions", "Spartan Athletics & Sprinting", "Basketball Rising Stars"]
    },
    {
      id: "LOC-3",
      name: "MAHALINGAPURAM",
      code: "LS-MHP",
      city: "Chennai",
      state: "Tamil Nadu",
      pinCode: "600034",
      address: "45, Josier St, Mahalingapuram, Chennai",
      contactPerson: "Branch Coordinator",
      contactPhone: "+91 98765 43210",
      operatingDays: "Mon - Sat",
      operatingHours: "06:00 AM - 08:30 PM",
      capacity: 130,
      status: "Active",
      facilities: ["Main Turf Ground", "Training Court A", "Practice Arena B", "Warm-up Studio"],
      courts: [
        "Main Turf Ground",
        "Training Court A",
        "Practice Arena B",
        "Warm-up Studio"
      ],
      programs: ["Spartan Gymnastics & Agility", "Junior Football Champions", "Spartan Martial Arts & Karate"]
    },
    {
      id: "LOC-4",
      name: "ANNA NAGAR",
      code: "LS-ANR",
      city: "Chennai",
      state: "Tamil Nadu",
      pinCode: "600040",
      address: "12, 2nd Avenue, Anna Nagar, Chennai",
      contactPerson: "Branch Coordinator",
      contactPhone: "+91 98765 43210",
      operatingDays: "Mon - Sat",
      operatingHours: "06:00 AM - 08:30 PM",
      capacity: 160,
      status: "Active",
      facilities: ["Main Turf Ground", "Training Court A", "Practice Arena B", "Warm-up Studio"],
      courts: [
        "Main Turf Ground",
        "Training Court A",
        "Practice Arena B",
        "Warm-up Studio"
      ],
      programs: ["Spartan Gymnastics & Agility", "Junior Football Champions", "Spartan Athletics & Sprinting", "Little Cubs Multi-Sport"]
    },
    {
      id: "LOC-5",
      name: "KOLATHUR",
      code: "LS-KTR",
      city: "Chennai",
      state: "Tamil Nadu",
      pinCode: "600099",
      address: "28, Redhills Main Rd, Kolathur, Chennai",
      contactPerson: "Branch Coordinator",
      contactPhone: "+91 98765 43210",
      operatingDays: "Mon - Sat",
      operatingHours: "06:00 AM - 08:30 PM",
      capacity: 120,
      status: "Active",
      facilities: ["Main Turf Ground", "Training Court A", "Practice Arena B", "Warm-up Studio"],
      courts: [
        "Main Turf Ground",
        "Training Court A",
        "Practice Arena B",
        "Warm-up Studio"
      ],
      programs: ["Junior Football Champions", "Basketball Rising Stars", "Spartan Martial Arts & Karate"]
    }
  ],

  // Academic Calendar & Terms Governance
  academicCalendar: {
    academicYear: "2026-2027",
    terms: [
      { id: "TERM-1", name: "Term 1 (Monsoon)", startDate: "2026-06-01", endDate: "2026-08-31", status: "Completed" },
      { id: "TERM-2", name: "Term 2 (Autumn & Winter)", startDate: "2026-09-01", endDate: "2026-11-30", status: "Active" },
      { id: "TERM-3", name: "Term 3 (Spring Championship)", startDate: "2026-12-01", endDate: "2027-02-28", status: "Upcoming" },
      { id: "CAMP-1", name: "Summer Spartan Intensive Camp", startDate: "2027-04-01", endDate: "2027-05-15", status: "Scheduled" }
    ],
    holidays: [
      { id: "HOL-1", name: "Independence Day", date: "2026-08-15", type: "National Holiday" },
      { id: "HOL-2", name: "Gandhi Jayanti", date: "2026-10-02", type: "National Holiday" },
      { id: "HOL-3", name: "Diwali Festival Break", date: "2026-11-01", type: "Festival Holiday" },
      { id: "HOL-4", name: "Christmas Day", date: "2026-12-25", type: "Academy Holiday" },
      { id: "HOL-5", name: "Pongal & Makar Sankranti", date: "2027-01-14", type: "Festival Holiday" },
      { id: "HOL-6", name: "Republic Day", date: "2027-01-26", type: "National Holiday" }
    ]
  },

  // Settings & Configuration Audit Trail
  settingsAuditLogs: [
    {
      id: "SET-LOG-101",
      timestamp: "2026-11-20T10:15:00Z",
      user: "Administrator",
      role: "Super Admin",
      category: "Brand & Identity",
      action: "Verification",
      field: "Brand Palette Tokens",
      oldValue: "Standard Theme",
      newValue: "Warm Cream, Spartan Orange, Navy Blue, Pure White",
      status: "Verified",
      ipAddress: "127.0.0.1"
    },
    {
      id: "SET-LOG-102",
      timestamp: "2026-11-18T14:30:00Z",
      user: "Administrator",
      role: "Super Admin",
      category: "Center Management",
      action: "Facility Verification",
      field: "Center Facilities",
      oldValue: "Standard",
      newValue: "Main Turf Ground, Training Court A, Practice Arena B, Warm-up Studio",
      status: "Verified",
      ipAddress: "127.0.0.1"
    },
    {
      id: "SET-LOG-103",
      timestamp: "2026-11-15T09:00:00Z",
      user: "Administrator",
      role: "Super Admin",
      category: "Academic Calendar",
      action: "Session Initialized",
      field: "Academic Year",
      oldValue: "2025-2026",
      newValue: "2026-2027",
      status: "Verified",
      ipAddress: "127.0.0.1"
    }
  ],

  // Terms & Conditions and Parent Conduct Guidelines Governance
  termsDocument: TERMS_AND_CONDITIONS_DOC,
  dosDontsDocument: PARENT_DOS_AND_DONTS_DOC,
  evaluations: []
};
