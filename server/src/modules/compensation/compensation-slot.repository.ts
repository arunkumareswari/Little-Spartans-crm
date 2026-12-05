import type { DbClient } from '../../lib/prisma.js';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';

export interface SlotView {
  id: string;
  batchLabel: string;
  date: string;
  startTime: string;
  endTime: string;
  capacity: number;
  center: { id: string; name: string };
  program: { id: string; name: string };
  children: Array<{ childId: string; code: string; name: string; creditId: string; note: string | null; missedDate: string }>;
}

export interface NewSlot {
  centerId: string;
  programId: string;
  batchLabel: string;
  date: string;
  startTime: string;
  endTime: string;
  capacity: number;
}

/** Persistence of make-up slots. Services depend on this interface, not on Prisma. */
export interface CompensationSlotRepository {
  list(): Promise<SlotView[]>;
  find(id: string): Promise<(SlotView & { program: { minAgeMonths: number; maxAgeMonths: number } }) | null>;
  create(slot: NewSlot, by: string): Promise<string>;
  book(input: { slotId: string; creditId: string; childId: string; note: string | null; by: string }): Promise<string>;
  /** Cancels the slot and returns the credits its kids had spent on it. */
  cancel(id: string, at: Date): Promise<string[]>;
}

const select = {
  id: true, batchLabel: true, slotDate: true, startTime: true, endTime: true, capacity: true,
  center: { select: { id: true, name: true } },
  program: { select: { id: true, name: true, minAgeMonths: true, maxAgeMonths: true } },
  bookings: {
    where: { releasedAt: null },
    orderBy: { createdAt: 'asc' },
    select: {
      childId: true, creditId: true, note: true,
      child: { select: { code: true, firstName: true, lastName: true } },
      credit: { select: { sourceAttendance: { select: { session: { select: { sessionDate: true } } } } } },
    },
  },
} as const;

export class PrismaCompensationSlotRepository implements CompensationSlotRepository {
  constructor(private readonly db: DbClient) {}

  private async query(where: { id?: string }) {
    const rows = await this.db.compensationSlot.findMany({ where: { ...where, cancelledAt: null }, select, orderBy: [{ slotDate: 'desc' }, { startTime: 'asc' }], take: 300 });
    return rows.map((r) => ({
      id: r.id, batchLabel: r.batchLabel, date: dateToIso(r.slotDate), startTime: r.startTime, endTime: r.endTime, capacity: r.capacity,
      center: r.center, program: r.program,
      children: r.bookings.map((b) => ({
        childId: b.childId, creditId: b.creditId, note: b.note, code: b.child.code,
        name: [b.child.firstName, b.child.lastName].filter(Boolean).join(' '),
        missedDate: dateToIso(b.credit.sourceAttendance.session.sessionDate),
      })),
    }));
  }

  list() {
    return this.query({});
  }

  async find(id: string) {
    return (await this.query({ id }))[0] ?? null;
  }

  async create(s: NewSlot, by: string): Promise<string> {
    const { date, ...rest } = s;
    return (await this.db.compensationSlot.create({ data: { ...rest, slotDate: isoToDate(date), createdBy: by }, select: { id: true } })).id;
  }

  async book(i: { slotId: string; creditId: string; childId: string; note: string | null; by: string }): Promise<string> {
    return (await this.db.compensationSlotBooking.create({ data: { slotId: i.slotId, creditId: i.creditId, childId: i.childId, note: i.note, createdBy: i.by }, select: { id: true } })).id;
  }

  async cancel(id: string, at: Date): Promise<string[]> {
    const live = await this.db.compensationSlotBooking.findMany({ where: { slotId: id, releasedAt: null }, select: { creditId: true } });
    await this.db.compensationSlotBooking.updateMany({ where: { slotId: id, releasedAt: null }, data: { releasedAt: at } });
    await this.db.compensationSlot.update({ where: { id }, data: { cancelledAt: at } });
    return live.map((b) => b.creditId);
  }
}
