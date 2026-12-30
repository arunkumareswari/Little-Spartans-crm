// The activity log in plain words: "holiday.declare" -> "Added holiday".
const THING = {
  achievement: 'achievement', attendance: 'attendance', badge: 'badge', badge_progress: 'badge progress', batch: 'batch', center: 'location', child: 'kid', coach: 'coach',
  coach_assignment: "batch's coach", coach_issue: 'coach issue', coach_leave: 'coach leave', coach_rating: 'coach rating', compensation: 'compensation class', demo: 'demo',
  development_dimension: 'development area', enrolment: "kid's program", equipment_item: 'equipment', equipment_request: 'equipment request', equipment_stock: 'equipment stock',
  evaluation: 'evaluation', evaluation_skill: 'evaluation skill', guardian: 'parent', holiday: 'holiday', lead: 'enquiry', milestone: 'milestone', observation: 'observation',
  observation_point: 'observation point', offer: 'offer', parent: 'parent details', payment: 'payment', plan: 'plan', program: 'program', session: 'class', user: 'login',
};
const DID = {
  activate: 'Activated', add: 'Added', approve: 'Approved', archive: 'Deactivated', assign: 'Booked', book: 'Booked', cancel: 'Cancelled', capture: 'Received', check: 'Checked', close: 'Closed',
  complete: 'Completed', confirm: 'Confirmed', create: 'Added', deactivate: 'Deactivated', declare: 'Added', delete: 'Deleted', fulfil: 'Completed', invite: 'Invited', mark: 'Marked', merge: 'Merged',
  move: 'Moved', reactivate: 'Activated', reject: 'Rejected', remove: 'Removed', renew: 'Renewed', report: 'Reported', request: 'Requested', reschedule: 'Moved', resolve: 'Resolved',
  resubmit: 'Sent again:', return: 'Sent back', save: 'Saved', set: 'Changed', submit: 'Submitted', update: 'Changed', void: 'Cancelled', withdraw: 'Withdrew',
};
const SPECIAL = {
  'attendance.override': 'Changed attendance', 'auth.invite_accepted': 'Accepted the invite', 'auth.locked': 'Login locked after wrong passwords', 'auth.login': 'Logged in', 'auth.login_failed': 'Wrong password',
  'auth.logout': 'Logged out', 'auth.mfa_enabled': 'Turned on the login code', 'auth.otp_unknown_number': 'Login code asked for an unknown number', 'auth.password_changed': 'Changed password',
  'auth.password_reset': 'Reset password', 'auth.password_reset_requested': 'Asked for a password reset', 'batch.waitlist_add': 'Added a kid to the waitlist', 'batch.waitlist_remove': 'Removed a kid from the waitlist',
  'child.comment': 'Added a note about a kid', 'child.sensitive.read': "Viewed a kid's private details", 'child.sensitive.update': "Changed a kid's private details", 'coach.invite_resent': "Sent the coach's login link again",
  'coach.photo_update': "Changed a coach's photo", 'coach.sensitive_update': "Changed a coach's private details", 'coach_assignment.remove_for_leave': 'Removed the coach from classes on leave',
  'coach_attendance.check_in': 'Coach checked in', 'coach_attendance.check_out': 'Coach checked out', 'compensation.slot_create': 'Added a compensation class time', 'compensation.slot_cancel': 'Cancelled a compensation class time',
  'consent.record': "Saved a parent's consent", 'consent.withdraw': "Removed a parent's consent", 'data.export': 'Downloaded data', 'demo.coach': "Changed the demo's coach", 'demo.override': 'Changed the demo result',
  'enrolment.create': 'Added a kid to a program', 'enrolment.end_date_recalculated': 'Due Date moved', 'guardian.set_primary': 'Changed the main parent', 'lead.activity': 'Added an enquiry note',
  'lead.auto_lost': 'Enquiry closed automatically', 'lead.convert': 'Enrolled a kid from an enquiry', 'lead.stage': "Changed the enquiry's stage", 'legal.accept': 'Accepted the terms', 'legal.draft_saved': 'Changed the terms',
  'legal.publish': 'Published the terms', 'parent.phone_change': "Changed a parent's phone number", 'session.copy_day': 'Copied classes to another day', 'session.details': 'Changed class details', 'session.restore': 'Put a moved class back',
  'settings.academic_year': 'Changed the academic year', 'settings.academy_profile': 'Changed the academy details', 'settings.brand_palette': 'Changed the brand colours', 'user.invite_resent': 'Sent the login link again',
  'user.reset_link': 'Made a password reset link', 'user.update_reset_mfa': 'Reset a login code', 'whatsapp.automation_update': 'Changed a WhatsApp automation', 'whatsapp.campaign_cancel': 'Cancelled a WhatsApp campaign',
  'whatsapp.campaign_create': 'Added a WhatsApp campaign', 'whatsapp.campaign_resume': 'Resumed a WhatsApp campaign', 'whatsapp.connect': 'Connected WhatsApp', 'whatsapp.disconnect': 'Disconnected WhatsApp',
  'whatsapp.parent_campaigns_pause': 'Stopped campaigns for a parent', 'whatsapp.parent_campaigns_resume': 'Allowed campaigns for a parent again', 'whatsapp.template_mapping': 'Changed a WhatsApp template',
  'whatsapp.templates_sync': 'Updated the WhatsApp templates', 'whatsapp.reply': 'Replied on WhatsApp', 'whatsapp.test_send': 'Sent a WhatsApp test message',
};

/** An action in plain words, with the name of what was changed when the server gives it. */
export function auditSentence(action, subject) {
  const [area, ...rest] = action.split('.');
  const words = (value) => value.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const verb = DID[rest.join('.')];
  const text = SPECIAL[action] || (THING[area] && verb ? `${verb} ${THING[area]}` : [words(area), rest.join(' ').replace(/_/g, ' ')].filter(Boolean).join(': '));
  return subject ? `${text}: ${subject}` : text;
}

export const ROLE_LABEL = { ADMIN: 'Admin', SUPER_COACH: 'Super Coach', COACH: 'Coach', PARENT: 'Parent' };

export const when = (value) => (value ? new Date(value).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Never');
