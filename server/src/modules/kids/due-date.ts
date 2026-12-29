import { addDays } from '../../lib/time-ist.js';

/** A missed class of a plan that can still be made up (`pending`), or the make-up classes booked for it. */
export interface CompensationState {
  pending: boolean;
  bookedDates: string[];
}

export const NO_COMPENSATION: CompensationState = { pending: false, bookedDates: [] };

/**
 * When a plan ends. It has two limits, the classes and the due date; whichever comes first:
 *  - `classesEnd`: the last class, a make-up booked after the regular ones counting. A renewal starts after it.
 *  - `dueDate`: the same, but while a missed class can still be made up, the plan's last make-up day
 *    (last regular class + the plan's extra weeks).
 */
export function dueDates(endDate: string, extraWeeks: number, comp: CompensationState): { classesEnd: string; dueDate: string } {
  const classesEnd = comp.bookedDates.reduce((last, d) => (d > last ? d : last), endDate);
  const limit = addDays(endDate, extraWeeks * 7);
  return { classesEnd, dueDate: comp.pending && limit > classesEnd ? limit : classesEnd };
}
