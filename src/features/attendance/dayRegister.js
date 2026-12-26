// Who belongs in the register of one day: the kids whose batch has a class that day, while their plan runs.

/** The batches with a class on `date` (a cancelled class or a holiday does not count). */
export const batchesOnDay = (classSchedules, date) =>
  new Set((classSchedules || []).filter((s) => s.date === date && s.status !== 'Cancelled').map((s) => s.batchId));

export const expectedOnDay = (student, date, batchIds) =>
  batchIds.has(student.batchId) && (!student.planFrom || student.planFrom <= date) && (!student.planTo || student.planTo >= date);
