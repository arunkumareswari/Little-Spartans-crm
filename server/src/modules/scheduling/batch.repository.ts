import type { Prisma } from '@prisma/client';
import type { Page, PaginationQuery } from '../../core/pagination.js';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { DbClient } from '../../lib/prisma.js';
import type { BatchRecord, BatchRosterItem, BatchStatus, BatchView, WaitlistItem } from './scheduling.types.js';
import { phaseOf } from '../kids/enrolment-phase.js';

export interface BatchFilter extends PaginationQuery {
  centerId?: string | undefined;
  programId?: string | undefined;
  status?: BatchStatus | undefined;
  /** IST date used to count upcoming sessions. */
  today: string;
}

export interface NewBatch {
  programId: string;
  centerId: string;
  name: string;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  capacity: number;
  validFrom: string;
  validTo: string | null;
  description?: string | null | undefined;
  ageLabel?: string | null | undefined;
  level?: string | null | undefined;
  defaultCoachId?: string | null | undefined;
  defaultCoach2Id?: string | null | undefined;
  coachesSetBy?: string | null | undefined;
  kidsPerCoach?: number | null | undefined;
  sessionsPerTerm?: number | null | undefined;
}

export type BatchPatch = Partial<NewBatch> & { status?: 'ACTIVE' | 'PAUSED' };

/** Narrow contract used by centre and program services to enforce S-09. */
export interface ActiveBatchCounter {
  countActiveForCenter(centerId: string): Promise<number>;
  countActiveForProgram(programId: string): Promise<number>;
}

export interface BatchRepository extends ActiveBatchCounter {
  list(filter: BatchFilter): Promise<Page<BatchView>>;
  findById(id: string): Promise<BatchRecord | null>;
  findViewById(id: string, today: string): Promise<BatchView | null>;
  /** Kids holding a seat now or later (active enrolments not yet ended), running ones first. */
  roster(batchId: string, today: string): Promise<BatchRosterItem[]>;
  /** True when a non-closed batch at this centre already uses the name (case-insensitive). */
  nameTaken(centerId: string, name: string, excludeId?: string): Promise<boolean>;
  create(input: NewBatch, createdBy: string): Promise<BatchRecord>;
  update(id: string, patch: BatchPatch): Promise<BatchRecord>;
  setGeneratedThrough(id: string, date: string | null): Promise<void>;
  close(id: string, at: Date): Promise<BatchRecord>;
  listActive(): Promise<BatchRecord[]>;
  waitlist(batchId: string): Promise<WaitlistItem[]>;
  kidExists(childId: string): Promise<boolean>;
  /** Adds the kid to the waiting list; a kid already on it stays once. */
  addToWaitlist(batchId: string, childId: string, by: string): Promise<void>;
  removeFromWaitlist(batchId: string, childId: string): Promise<boolean>;
}

const recordSelect = {
  id: true, programId: true, centerId: true, name: true, daysOfWeek: true, startTime: true, endTime: true,
  capacity: true, validFrom: true, validTo: true, status: true, generatedThrough: true, closedAt: true, createdAt: true, description: true, ageLabel: true, level: true,
  defaultCoachId: true, defaultCoach2Id: true, coachesSetBy: true, kidsPerCoach: true, sessionsPerTerm: true,
} as const satisfies Prisma.BatchSelect;

type RecordRow = Prisma.BatchGetPayload<{ select: typeof recordSelect }>;

export function toBatchRecord(row: RecordRow): BatchRecord {
  return {
    ...row,
    validFrom: dateToIso(row.validFrom),
    validTo: row.validTo ? dateToIso(row.validTo) : null,
    generatedThrough: row.generatedThrough ? dateToIso(row.generatedThrough) : null,
  };
}

const coachName = { select: { id: true, user: { select: { fullName: true } } } } as const;
const toCoachRef = (c: { id: string; user: { fullName: string } } | null) => (c ? { id: c.id, name: c.user.fullName } : null);

const viewSelect = (today: string) =>
  ({
    ...recordSelect,
    center: { select: { id: true, name: true } },
    program: { select: { id: true, name: true, minAgeMonths: true, maxAgeMonths: true } },
    defaultCoach: coachName,
    defaultCoach2: coachName,
    // One row per kid: a renewed kid has two plans and is still one kid. A pending pack holds its seat.
    enrolments: { where: { status: { in: ['ACTIVE' as const, 'PENDING' as const] }, endDate: { gte: isoToDate(today) } }, distinct: ['childId' as const], select: { childId: true } },
    _count: {
      select: {
        sessions: { where: { sessionDate: { gte: isoToDate(today) }, status: 'SCHEDULED' as const } },
        waitlist: true,
      },
    },
  }) satisfies Prisma.BatchSelect;

function toBatchView(row: Prisma.BatchGetPayload<{ select: ReturnType<typeof viewSelect> }>): BatchView {
  const { center, program, defaultCoach, defaultCoach2, _count, enrolments, ...rest } = row;
  return {
    ...toBatchRecord(rest), center, program, defaultCoach: toCoachRef(defaultCoach), defaultCoach2: toCoachRef(defaultCoach2),
    upcomingSessions: _count.sessions, enrolled: enrolments.length, waitlisted: _count.waitlist,
  };
}

export class PrismaBatchRepository implements BatchRepository, ActiveBatchCounter {
  constructor(private readonly db: DbClient) {}

  async list({ page, limit, centerId, programId, status, today }: BatchFilter): Promise<Page<BatchView>> {
    const where: Prisma.BatchWhereInput = {
      ...(centerId ? { centerId } : {}),
      ...(programId ? { programId } : {}),
      ...(status ? { status } : { status: { not: 'CLOSED' } }),
    };
    const [rows, total] = await Promise.all([
      this.db.batch.findMany({
        where, select: viewSelect(today), orderBy: [{ center: { name: 'asc' } }, { startTime: 'asc' }, { name: 'asc' }],
        skip: (page - 1) * limit, take: limit,
      }),
      this.db.batch.count({ where }),
    ]);
    return { items: rows.map(toBatchView), total, page, limit };
  }

  async findById(id: string): Promise<BatchRecord | null> {
    const row = await this.db.batch.findUnique({ where: { id }, select: recordSelect });
    return row ? toBatchRecord(row) : null;
  }

  async findViewById(id: string, today: string): Promise<BatchView | null> {
    const row = await this.db.batch.findUnique({ where: { id }, select: viewSelect(today) });
    return row ? toBatchView(row) : null;
  }

  async roster(batchId: string, today: string): Promise<BatchRosterItem[]> {
    const rows = await this.db.enrolment.findMany({
      where: { batchId, status: 'ACTIVE', endDate: { gte: isoToDate(today) } },
      include: { child: { select: { id: true, code: true, firstName: true, lastName: true, dob: true, guardianships: { where: { isPrimary: true }, take: 1, select: { parent: { select: { fullName: true } } } } } } },
      orderBy: [{ startDate: 'asc' }, { child: { firstName: 'asc' } }],
    });
    return rows
      .map((e) => ({
        enrolmentId: e.id, kidId: e.child.id, code: e.child.code, name: [e.child.firstName, e.child.lastName].filter(Boolean).join(' '),
        dob: dateToIso(e.child.dob), startDate: dateToIso(e.startDate), endDate: dateToIso(e.endDate),
        version: e.version,
        parentName: e.child.guardianships[0]?.parent.fullName ?? null,
        phase: phaseOf({ status: 'ACTIVE', firstSessionDate: dateToIso(e.firstSessionDate), endDate: dateToIso(e.endDate) }, today) as 'UPCOMING' | 'RUNNING',
      }))
      .sort((a, b) => (a.phase === b.phase ? 0 : a.phase === 'RUNNING' ? -1 : 1));
  }

  async nameTaken(centerId: string, name: string, excludeId?: string): Promise<boolean> {
    const count = await this.db.batch.count({
      where: { centerId, status: { not: 'CLOSED' }, name: { equals: name, mode: 'insensitive' }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    });
    return count > 0;
  }

  async create(input: NewBatch, createdBy: string): Promise<BatchRecord> {
    const row = await this.db.batch.create({
      data: { ...input, validFrom: isoToDate(input.validFrom), validTo: input.validTo ? isoToDate(input.validTo) : null, createdBy },
      select: recordSelect,
    });
    return toBatchRecord(row);
  }

  async update(id: string, patch: BatchPatch): Promise<BatchRecord> {
    const { validFrom, validTo, ...rest } = patch;
    const row = await this.db.batch.update({
      where: { id },
      data: {
        ...rest,
        ...(validFrom !== undefined ? { validFrom: isoToDate(validFrom) } : {}),
        ...(validTo !== undefined ? { validTo: validTo ? isoToDate(validTo) : null } : {}),
      },
      select: recordSelect,
    });
    return toBatchRecord(row);
  }

  async setGeneratedThrough(id: string, date: string | null): Promise<void> {
    await this.db.batch.update({ where: { id }, data: { generatedThrough: date ? isoToDate(date) : null } });
  }

  async close(id: string, at: Date): Promise<BatchRecord> {
    return toBatchRecord(await this.db.batch.update({ where: { id }, data: { status: 'CLOSED', closedAt: at }, select: recordSelect }));
  }

  async listActive(): Promise<BatchRecord[]> {
    const rows = await this.db.batch.findMany({ where: { status: 'ACTIVE' }, select: recordSelect, orderBy: { createdAt: 'asc' } });
    return rows.map(toBatchRecord);
  }

  async waitlist(batchId: string): Promise<WaitlistItem[]> {
    const rows = await this.db.batchWaitlist.findMany({
      where: { batchId },
      include: { child: { select: { id: true, code: true, firstName: true, lastName: true, dob: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((w) => ({ kidId: w.child.id, code: w.child.code, name: [w.child.firstName, w.child.lastName].filter(Boolean).join(' '), dob: dateToIso(w.child.dob), addedAt: w.createdAt }));
  }

  async kidExists(childId: string): Promise<boolean> {
    return (await this.db.child.count({ where: { id: childId } })) > 0;
  }

  async addToWaitlist(batchId: string, childId: string, by: string): Promise<void> {
    await this.db.batchWaitlist.upsert({ where: { batchId_childId: { batchId, childId } }, create: { batchId, childId, createdBy: by }, update: {} });
  }

  async removeFromWaitlist(batchId: string, childId: string): Promise<boolean> {
    return (await this.db.batchWaitlist.deleteMany({ where: { batchId, childId } })).count > 0;
  }

  countActiveForCenter(centerId: string): Promise<number> {
    return this.db.batch.count({ where: { centerId, status: { not: 'CLOSED' } } });
  }

  countActiveForProgram(programId: string): Promise<number> {
    return this.db.batch.count({ where: { programId, status: { not: 'CLOSED' } } });
  }
}
