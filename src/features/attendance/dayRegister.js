// Who belongs in the register of one day: the kids whose batch has a class that day, while their plan runs.

const NOT_HELD = ['Cancelled', 'Holiday', 'Rescheduled'];

/** The batches with a class on `date` (a cancelled or moved class or a holiday does not count). */
export const batchesOnDay = (classSchedules, date) =>
  new Set((classSchedules || []).filter((s) => s.date === date && !NOT_HELD.includes(s.status)).map((s) => s.batchId));

/** Counted as Active, like the Kids page: not withdrawn, ended or awaiting payment. */
export const isActiveKid = (s) => (s.phase ? s.phase === 'RUNNING' || s.phase === 'UPCOMING' : (s.status || 'Active') !== 'Inactive');

export const expectedOnDay = (student, date, batchIds) =>
  batchIds.has(student.batchId) && (!student.planFrom || student.planFrom <= date) && (!student.planTo || student.planTo >= date);
