import { describe, expect, it } from 'vitest';
import { auditSentence } from './auditText';

describe('auditSentence', () => {
  it.each([
    ['holiday.declare', 'Pongal', 'Added holiday: Pongal'],
    ['center.deactivate', 'KK Nagar', 'Deactivated location: KK Nagar'],
    ['enrolment.end_date_recalculated', null, 'Due Date moved'],
    ['auth.login', undefined, 'Logged in'],
    ['session.reschedule', undefined, 'Moved class'],
  ])('%s', (action, subject, text) => expect(auditSentence(action, subject)).toBe(text));

  it('still reads well for an action or a source it does not know', () => {
    expect(auditSentence('robot.dance_now')).toBe('Robot: dance now');
    expect(auditSentence('walk_in')).toBe('Walk in');
  });
});
