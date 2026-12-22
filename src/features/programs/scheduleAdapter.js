// Class sessions: API records <-> the "class schedule" rows of the Class Schedules page.
import { addDaysIso, mondayOf } from '../scheduling/sessionAdapter';
import { to12h } from './batchPageAdapter';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const STATUS = { SCHEDULED: 'Scheduled', COMPLETED: 'Completed', CANCELLED: 'Cancelled', HOLIDAY: 'Cancelled' };

export function toUiSchedule(session, { details, assignments = [], batch, istTime, leaveCoach = null }) {
  const startTime = istTime(session.startAt);
  const endTime = istTime(session.endAt);

  const [lead, ...others] = [...assignments].sort((a, b) => a.role.localeCompare(b.role));
  const start = startTime;
  const end = endTime;
  return {
    id: session.id,
    batchId: session.batchId,
    className: details?.title || session.batch.name,
    location: session.center.name,
    program: session.program.name,
    batch: session.batch.name,
    date: session.sessionDate,
    weekday: WEEKDAYS[(new Date(`${session.sessionDate}T00:00:00Z`).getUTCDay() + 6) % 7],
    startTime: start,
    endTime: end,
    timingDisplay: `${to12h(start)} – ${to12h(end)}`,
    timing: `${to12h(start)} – ${to12h(end)}`,
    venue: details?.venue || '',
    capacity: batch?.capacity || 0,
    notes: details?.notes || (session.holiday ? `Holiday: ${session.holiday.note || session.holiday.reason}` : session.cancelReason || ''),
    coachId: lead?.coach.id || '',
    coachName: lead?.coach.name || 'Unassigned Coach',
    // The coach who went on approved leave, while no one covers the class yet.
    leaveCoachName: !lead && leaveCoach ? leaveCoach.name : '',
    assignmentId: lead?.id || null,
    additionalCoaches: others.map((a) => ({ coachId: a.coach.id, coachName: a.coach.name, assignmentId: a.id })),
    status: STATUS[session.status] || 'Scheduled',
  };
}

/** The dates the form asks for: the chosen weekdays over the chosen number of weeks, or just the date. */
export function datesFor(payload, today) {
  const weeks = payload.weeks || 1;
  const days = payload.recurringDays || [];
  if (weeks <= 1 && days.length <= 1) return [payload.date];
  const monday = mondayOf(payload.date);
  const dates = [];
  for (let week = 0; week < weeks; week += 1) {
    for (const day of days.length ? days : [payload.weekday]) {
      const date = addDaysIso(monday, week * 7 + WEEKDAYS.indexOf(day));
      if (date >= payload.date && date >= today) dates.push(date);
    }
  }
  return dates.length ? dates.slice(0, 60) : [payload.date];
}
