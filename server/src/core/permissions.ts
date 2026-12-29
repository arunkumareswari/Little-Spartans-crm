/**
 * Permission catalogue and default role grants.
 * Source: docs/design/02_LLD.md section 5 (RBAC permission matrix).
 *
 * Grants are seeded into the `role_permissions` table and read from there at
 * runtime, so changing who can do what is a data change, not a code change.
 * "own"-scoped grants are granted here; the scope itself is enforced by the
 * module's repository/policy (e.g. a coach only sees their own sessions).
 */
export const ROLES = ['ADMIN', 'SUPER_COACH', 'COACH', 'PARENT'] as const;
export type RoleName = (typeof ROLES)[number];

export const PERMISSIONS = [
  'lead:read',
  'lead:write',
  'lead:enrol',
  'demo:read',
  'demo:write',
  /** A coach marks the demos given to them (D-10). */
  'demo:mark',
  'customer:read',
  'customer:write',
  'enrolment:write',
  'customer:list',
  'child_sensitive:read',
  'child_sensitive:write',
  'master:write',
  'plan:write',
  'payment:read',
  'payment:write',
  'session:event',
  'session:complete',
  'schedule:read',
  'session:plan',
  'coach_assignment:read',
  'coach_assignment:write',
  'attendance:mark',
  'attendance:override',
  'attendance:read',
  'coach_attendance:self',
  'coach_attendance:read',
  'comp:request',
  'comp:decide',
  'comp:summary',
  'comp:read',
  'class:move',
  'break:request',
  'break:decide',
  'coach:read',
  'coach:write',
  'coach_sensitive:read',
  'coach_sensitive:write',
  'coach_rating:write',
  'coach_rating:read',
  'leave:request',
  'leave:review',
  'leave:decide',
  'training:write',
  'lesson_plan:write',
  'dossier:write',
  'dossier:ack',
  'evaluation:write',
  'evaluation:confirm',
  'evaluation_skill:write',
  'catalog:write',
  'progress:read',
  'mobak:request',
  'mobak:confirm',
  'mobak:results',
  'mobak:verify',
  'media:upload',
  'media:approve',
  'media:view',
  'equipment:master',
  'equipment_request:create',
  'equipment:check',
  'equipment_request:review',
  'equipment_request:fulfil',
  'coach_issue:report',
  'coach_issue:read',
  'coach_issue:resolve',
  'feedback:create',
  'feedback:moderate',
  'ticket:create',
  'ticket:handle',
  'announcement:send',
  'template:write',
  /** Connect the academy's WhatsApp number and send a test message (Module 7). */
  'whatsapp:connect',
  /** See WhatsApp messages: the inbox and the message log. */
  'whatsapp:read',
  'audit:read',
  'legal:publish',
  'bi:read',
  'user:manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const DEFAULT_ROLE_PERMISSIONS: Record<RoleName, readonly Permission[]> = {
  ADMIN: [
    'lead:read', 'lead:write', 'lead:enrol',
    'demo:read', 'demo:write',
    'customer:read', 'customer:write', 'enrolment:write',
    'customer:list', 'child_sensitive:read', 'child_sensitive:write', // admin-only: parents also hold customer:read/write for their own data
    'master:write', 'plan:write', 'payment:read', 'payment:write', 'session:event', 'schedule:read',
    'coach_assignment:read', 'coach_assignment:write', // the Admin assigns coaches too (changed from BR-23 on the co-developer's request)
    'attendance:mark', 'attendance:override', 'attendance:read',
    'coach_attendance:read',
    'comp:request', 'comp:decide', 'class:move', 'comp:read', 'comp:summary', 'break:request', 'break:decide',
    'coach:read', 'coach:write', 'coach_rating:read', 'coach_sensitive:read', 'coach_sensitive:write',
    'coach_issue:read', 'coach_issue:resolve',
    'leave:decide',
    'dossier:write',
    'progress:read',
    'mobak:confirm',
    'media:upload', 'media:view',
    'equipment:master', 'equipment_request:fulfil',
    'ticket:handle',
    'announcement:send', 'template:write', 'whatsapp:connect', 'whatsapp:read',
    'audit:read', 'bi:read', 'user:manage', 'legal:publish',
  ],
  SUPER_COACH: [
    'demo:read', 'customer:read',
    'session:plan', 'schedule:read', // session:plan also lets the Super Coach add classes (class-plan routes)
    'coach_assignment:read', 'coach_assignment:write',
    'attendance:read', 'coach_attendance:read',
    // The Super Coach manages coaches like the Admin: add, edit, KYC and pay, deactivate, delete (changed from BR-26 on the client's request).
    'coach:read', 'coach:write', 'coach_sensitive:read', 'coach_sensitive:write',
    'coach_rating:write', 'coach_rating:read',
    'coach_issue:report', 'coach_issue:read',
    'comp:read', 'comp:summary', 'comp:decide', // books, moves and cancels compensation classes like the Admin
    'class:move', // one class of a kid at another location
    'leave:review', 'leave:request', // leave:request: their own leave, or a coach's (LV-08)
    'training:write', 'lesson_plan:write',
    'evaluation:confirm', 'evaluation_skill:write', 'catalog:write', 'progress:read',
    'mobak:request', 'mobak:verify',
    'media:upload', 'media:approve', 'media:view',
    'equipment:master', 'equipment_request:review', 'equipment_request:fulfil', // the equipment list and fulfilment, like the Admin
    'feedback:moderate', 'ticket:handle',
    'bi:read',
  ],
  COACH: [
    'demo:read', 'demo:mark', 'customer:read',
    'coach_assignment:read',
    'attendance:mark', 'attendance:read',
    'session:complete', // own assigned classes only, once they have started
    'coach_attendance:self', 'coach_attendance:read',
    'coach:read', 'coach_sensitive:read', // self only, masked
    'leave:request',
    'coach_rating:read', // own rating, once entered (CR-05)
    'dossier:ack',
    'evaluation:write', 'progress:read',
    'mobak:results',
    'media:upload', 'media:view',
    'equipment_request:create', 'equipment:check',
    'feedback:create', 'ticket:create',
  ],
  PARENT: [
    'customer:read', 'customer:write',
    'coach_assignment:read',
    'attendance:read',
    'comp:request', 'break:request',
    'coach:read',
    'progress:read',
    'mobak:request',
    'media:upload', 'media:view',
    'feedback:create', 'ticket:create',
  ],
};

/** When a user holds several roles, the most privileged becomes the default active role. */
export const ROLE_PRIORITY: readonly RoleName[] = ['ADMIN', 'SUPER_COACH', 'COACH', 'PARENT'];
