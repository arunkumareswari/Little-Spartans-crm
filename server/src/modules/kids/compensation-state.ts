import type { DbClient } from '../../lib/prisma.js';
import { dateToIso } from '../../lib/time-ist.js';
import type { CompensationState } from './due-date.js';

/** The missed classes and booked make-ups of each enrolment, for its due date. */
export async function compensationStates(db: DbClient, enrolmentIds: string[]): Promise<Map<string, CompensationState>> {
  const states = new Map<string, CompensationState>();
  if (enrolmentIds.length === 0) return states;
  const credits = await db.compensationCredit.findMany({
    where: { enrolmentId: { in: enrolmentIds }, status: { in: ['AVAILABLE', 'USED'] } },
    select: { enrolmentId: true, status: true, bookings: { where: { status: { not: 'CANCELLED' } }, select: { targetSession: { select: { sessionDate: true } } } } },
  });
  for (const c of credits) {
    const s = states.get(c.enrolmentId) ?? { pending: false, bookedDates: [] };
    if (c.status === 'AVAILABLE') s.pending = true;
    s.bookedDates.push(...c.bookings.map((b) => dateToIso(b.targetSession.sessionDate)));
    states.set(c.enrolmentId, s);
  }
  return states;
}
