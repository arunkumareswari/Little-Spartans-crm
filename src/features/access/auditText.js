/** "compensation.slot_create" -> "Compensation: slot create" */
export function auditSentence(action) {
  const [area, ...rest] = action.split('.');
  const words = (value) => value.replace(/_/g, ' ');
  const head = words(area).replace(/^./, (c) => c.toUpperCase());
  return rest.length ? `${head}: ${words(rest.join(' '))}` : head;
}

export const ROLE_LABEL = { ADMIN: 'Admin', SUPER_COACH: 'Super Coach', COACH: 'Coach', PARENT: 'Parent' };

export const when = (value) => (value ? new Date(value).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Never');
