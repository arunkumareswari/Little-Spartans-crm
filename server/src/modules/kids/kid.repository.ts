import { compensationStates } from './compensation-state.js';
import { dueDates, NO_COMPENSATION, type CompensationState } from './due-date.js';
import { LIVE_MOVE } from '../compensation/class-move.repository.js';
import type { Mark } from './class-days.js';
import type { Prisma } from '@prisma/client';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { DbClient } from '../../lib/prisma.js';
import type {
  ChildRecord, ConsentPurpose, ConsentRecord, EnrolmentRecord, EnrolmentWithContext, GuardianLink, KidListFilter, KidWithEnrolments,
  NewChild, NewConsent, NewEnrolment, NewParent, ParentRecord,
} from './kid.types.js';
import type { Gender, Relationship } from './kid.types.js';

/** A class attended at another location in place of the batch's own. */
export interface MovedClass {
  fromSessionId: string;
  sessionId: string;
  startAt: Date;
  endAt: Date;
  date: string;
  batchName: string;
  centerName: string;
}

export interface ChildPatch {
  firstName?: string;
  lastName?: string | null;
  dob?: string;
  gender?: Gender | null;
  specialNeeds?: boolean;
}

export interface SensitiveNotes {
  specialNeedsNotesEnc: Uint8Array | null;
  medicalNotesEnc: Uint8Array | null;
}

export interface ParentPatch {
  fullName?: string;
  email?: string | null;
  relationship?: Relationship;
  phoneE164?: string;
  whatsappOptIn?: boolean;
  whatsappMarketingOptIn?: boolean;
}

/** Children, parents, guardianships, consents and the kid-code counter. */
export interface KidComment {
  id: string;
  body: string;
  authorName: string;
  createdAt: Date;
}

export interface KidRepository {
  /** Newest first. */
  listComments(childId: string): Promise<KidComment[]>;
  addComment(input: { childId: string; authorId: string; authorName: string; body: string }): Promise<KidComment>;
  nextSequence(name: string): Promise<number>;
  createChild(input: NewChild, createdBy: string): Promise<ChildRecord>;
  findChild(id: string): Promise<ChildRecord | null>;
  updateChild(id: string, patch: ChildPatch): Promise<ChildRecord>;
  getSensitive(id: string): Promise<SensitiveNotes | null>;
  setSensitive(id: string, notes: Partial<SensitiveNotes>): Promise<void>;
  /** Kids (with their enrolments at the filtered centre/program) matching the filter. Derived fields and paging are the service's job. */
  listWithEnrolments(filter: KidListFilter): Promise<KidWithEnrolments[]>;

  /**
   * Removes a kid with their plans, consents and comments, and a parent left with no kid (and that parent's login).
   * Fails on a foreign key when payments, attendance or other records point at them.
   */
  deletePermanently(childId: string): Promise<void>;

  findParentByPhone(phoneE164: string): Promise<ParentRecord | null>;
  findParent(id: string): Promise<ParentRecord | null>;
  createParent(input: NewParent, createdBy: string): Promise<ParentRecord>;
  updateParent(id: string, patch: ParentPatch): Promise<ParentRecord>;
  kidsOfParent(parentId: string): Promise<{ id: string; code: string; firstName: string }[]>;

  guardiansOf(childId: string): Promise<GuardianLink[]>;
  link(parentId: string, childId: string, isPrimary: boolean): Promise<void>;
  unlink(parentId: string, childId: string): Promise<void>;
  setPrimary(childId: string, parentId: string): Promise<void>;

  addConsent(input: NewConsent, recordedBy: string): Promise<ConsentRecord>;
  consentsOf(childId: string): Promise<ConsentRecord[]>;
  /** The enquiry this kid was enrolled from (L-12), if any. */
  originLead(childId: string): Promise<{ id: string; code: string } | null>;
  findConsent(id: string): Promise<ConsentRecord | null>;
  withdrawConsent(id: string, at: Date): Promise<void>;
  /** Withdraws every open consent this parent gave for a purpose, for all their kids. */
  withdrawConsentsOfParent(parentId: string, purpose: ConsentPurpose, at: Date): Promise<void>;
}

export interface EnrolmentSpanRow {
  id: string;
  childId: string;
  status: 'ACTIVE' | 'WITHDRAWN' | 'PENDING';
  firstSessionDate: string;
  endDate: string;
  withdrawnOn: string | null;
}

export interface EnrolmentRepository {
  create(input: NewEnrolment, activatedBy: string): Promise<EnrolmentRecord>;
  findById(id: string): Promise<EnrolmentWithContext | null>;
  forChild(childId: string): Promise<EnrolmentWithContext[]>;
  /** Enrolments of a batch that overlap the range (withdrawn ones included; the rules decide). */
  spansForBatch(batchId: string, range: { from: string; to: string }): Promise<EnrolmentSpanRow[]>;
  /** ACTIVE enrolments of a batch that have not ended before `fromDate` (K-33, K-34). */
  openForBatch(batchId: string, fromDate: string): Promise<EnrolmentWithContext[]>;
  updateDates(id: string, dates: { firstSessionDate: string; baseEndDate: string; endDate: string }): Promise<void>;
  setAgeBandOverride(id: string, reason: string): Promise<void>;
  /** Returns false when `version` is stale (K-62). */
  withdraw(id: string, details: { withdrawnOn: string; reason: string; version: number }): Promise<boolean>;
  /** A withdrawn plan's coming compensation classes are cancelled and its unused ones closed. Returns how many classes were cancelled. */
  closeCompensation(id: string, details: { from: string; now: Date; reason: string }): Promise<number>;
  /** A PAID payment of the kid recorded since the enrolment was made, or covering its start month. */
  hasPaymentFor(id: string): Promise<boolean>;
  /** The kid's attendance marks in this term, and the compensation classes booked with its credits. */
  classRecords(id: string): Promise<{ marks: Mark[]; compensations: { sessionId: string; startAt: Date; endAt: Date; date: string; batchName: string; centerName: string }[] ; moved: MovedClass[] }>;
  /** Names of the coaches on these sessions, first coach first. */
  coachesOn(sessionIds: string[]): Promise<Map<string, string[]>>;
  /** PENDING -> ACTIVE with the dates counted from the activation. Returns false when it is no longer pending. */
  activate(id: string, details: { firstSessionDate: string; endDate: string; activatedBy: string }): Promise<boolean>;
}

// ─── Prisma implementations ─────────────────────────────────────────

const parentSelect = { id: true, userId: true, fullName: true, phoneE164: true, email: true, relationship: true, whatsappOptIn: true, whatsappMarketingOptIn: true } as const satisfies Prisma.ParentSelect;
const childSelect = { id: true, code: true, firstName: true, lastName: true, dob: true, gender: true, specialNeeds: true, status: true, createdAt: true } as const satisfies Prisma.ChildSelect;
const consentSelect = { id: true, childId: true, parentId: true, purpose: true, policyVersion: true, method: true, evidenceNote: true, grantedAt: true, withdrawnAt: true } as const satisfies Prisma.ConsentSelect;

const toChild = (row: Prisma.ChildGetPayload<{ select: typeof childSelect }>): ChildRecord => ({ ...row, dob: dateToIso(row.dob) });

const enrolmentSelect = {
  id: true, childId: true, batchId: true, programId: true, planId: true, renewalOfId: true, termNo: true, paymentNote: true,
  startDate: true, firstSessionDate: true, baseEndDate: true, endDate: true, sessionsTotal: true, status: true,
  ageBandOverrideReason: true, withdrawnOn: true, withdrawReason: true, activatedAt: true, version: true,
  renewedBy: { select: { id: true } },
} as const satisfies Prisma.EnrolmentSelect;

const contextSelect = {
  ...enrolmentSelect,
  plan: { select: { id: true, name: true, paidWeeks: true, extraWeeks: true, compensationAllowed: true } },
  program: { select: { id: true, name: true, family: true, sessionsPerWeek: true, minAgeMonths: true, maxAgeMonths: true } },
  batch: { select: { id: true, name: true, daysOfWeek: true, startTime: true, endTime: true, centerId: true, validFrom: true, validTo: true, generatedThrough: true, capacity: true, center: { select: { id: true, name: true } } } },
} as const satisfies Prisma.EnrolmentSelect;

type EnrolmentRow = Prisma.EnrolmentGetPayload<{ select: typeof enrolmentSelect }>;
type ContextRow = Prisma.EnrolmentGetPayload<{ select: typeof contextSelect }>;

const opt = (d: Date | null) => (d ? dateToIso(d) : null);

function toRecord(row: EnrolmentRow): EnrolmentRecord {
  const { renewedBy, ...rest } = row;
  return {
    ...rest,
    renewedById: renewedBy?.id ?? null,
    startDate: dateToIso(row.startDate),
    firstSessionDate: dateToIso(row.firstSessionDate),
    baseEndDate: dateToIso(row.baseEndDate),
    endDate: dateToIso(row.endDate),
    withdrawnOn: opt(row.withdrawnOn),
  };
}

function toContext(row: ContextRow, comp: CompensationState = NO_COMPENSATION): EnrolmentWithContext {
  const { program, batch, plan, ...rest } = row;
  const { center, ...b } = batch;
  return {
    ...toRecord(rest),
    ...dueDates(dateToIso(row.endDate), plan?.extraWeeks ?? 0, comp),
    program,
    plan,
    center,
    batch: { ...b, validFrom: dateToIso(b.validFrom), validTo: opt(b.validTo), generatedThrough: opt(b.generatedThrough) },
  };
}

async function toContexts(db: DbClient, rows: ContextRow[]): Promise<EnrolmentWithContext[]> {
  const states = await compensationStates(db, rows.map((r) => r.id));
  return rows.map((r) => toContext(r, states.get(r.id)));
}

export class PrismaKidRepository implements KidRepository {
  constructor(private readonly db: DbClient) {}

  async deletePermanently(childId: string): Promise<void> {
    const parents = (await this.db.guardianship.findMany({ where: { childId }, select: { parent: { select: { id: true, userId: true } } } })).map((g) => g.parent);
    await this.db.childComment.deleteMany({ where: { childId } });
    await this.db.consent.deleteMany({ where: { childId } });
    await this.db.enrolment.deleteMany({ where: { childId } });
    await this.db.guardianship.deleteMany({ where: { childId } });
    await this.db.child.delete({ where: { id: childId } });
    for (const parent of parents) {
      if ((await this.db.guardianship.count({ where: { parentId: parent.id } })) > 0) continue;
      await this.db.consent.deleteMany({ where: { parentId: parent.id } });
      await this.db.parent.delete({ where: { id: parent.id } });
      // A login that is also something else (staff) is left alone.
      if ((await this.db.userRole.count({ where: { userId: parent.userId, role: { not: 'PARENT' } } })) === 0) await this.db.user.delete({ where: { id: parent.userId } });
    }
  }

  listComments(childId: string): Promise<KidComment[]> {
    return this.db.childComment.findMany({ where: { childId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 200, select: { id: true, body: true, authorName: true, createdAt: true } });
  }

  addComment(input: { childId: string; authorId: string; authorName: string; body: string }): Promise<KidComment> {
    return this.db.childComment.create({ data: input, select: { id: true, body: true, authorName: true, createdAt: true } });
  }

  async nextSequence(name: string): Promise<number> {
    const rows = await this.db.$queryRaw<{ value: number }[]>`
      INSERT INTO id_sequences (name, value) VALUES (${name}, 1)
      ON CONFLICT (name) DO UPDATE SET value = id_sequences.value + 1
      RETURNING value`;
    return rows[0]!.value;
  }

  async createChild(input: NewChild, createdBy: string): Promise<ChildRecord> {
    const { dob, specialNeedsNotesEnc, medicalNotesEnc, ...rest } = input;
    const row = await this.db.child.create({
      data: { ...rest, dob: isoToDate(dob), specialNeedsNotesEnc: specialNeedsNotesEnc ? Buffer.from(specialNeedsNotesEnc) : null, medicalNotesEnc: medicalNotesEnc ? Buffer.from(medicalNotesEnc) : null, createdBy },
      select: childSelect,
    });
    return toChild(row);
  }

  async findChild(id: string): Promise<ChildRecord | null> {
    const row = await this.db.child.findUnique({ where: { id }, select: childSelect });
    return row ? toChild(row) : null;
  }

  async updateChild(id: string, patch: ChildPatch): Promise<ChildRecord> {
    const { dob, ...rest } = patch;
    const row = await this.db.child.update({ where: { id }, data: { ...rest, ...(dob ? { dob: isoToDate(dob) } : {}) }, select: childSelect });
    return toChild(row);
  }

  async getSensitive(id: string): Promise<SensitiveNotes | null> {
    return this.db.child.findUnique({ where: { id }, select: { specialNeedsNotesEnc: true, medicalNotesEnc: true } });
  }

  async setSensitive(id: string, notes: Partial<SensitiveNotes>): Promise<void> {
    const data: Prisma.ChildUpdateInput = {};
    if (notes.specialNeedsNotesEnc !== undefined) data.specialNeedsNotesEnc = notes.specialNeedsNotesEnc ? Buffer.from(notes.specialNeedsNotesEnc) : null;
    if (notes.medicalNotesEnc !== undefined) data.medicalNotesEnc = notes.medicalNotesEnc ? Buffer.from(notes.medicalNotesEnc) : null;
    await this.db.child.update({ where: { id }, data });
  }

  async listWithEnrolments(filter: KidListFilter): Promise<KidWithEnrolments[]> {
    const and: Prisma.ChildWhereInput[] = [];
    const search = filter.search?.trim();
    if (search) {
      const digits = search.replace(/\D/g, '');
      and.push({
        OR: [
          { firstName: { contains: search, mode: 'insensitive' } },
          { lastName: { contains: search, mode: 'insensitive' } },
          { code: { contains: search, mode: 'insensitive' } },
          // A full name: every word is in the first or the last name.
          { AND: search.split(/\s+/).map((word) => ({ OR: [{ firstName: { contains: word, mode: 'insensitive' as const } }, { lastName: { contains: word, mode: 'insensitive' as const } }] })) },
          { guardianships: { some: { parent: { fullName: { contains: search, mode: 'insensitive' } } } } },
          ...(digits.length >= 3 ? [{ guardianships: { some: { parent: { phoneE164: { contains: digits } } } } }] : []),
        ],
      });
    }
    const enrolmentWhere: Prisma.EnrolmentWhereInput = {
      ...(filter.centerId ? { batch: { centerId: filter.centerId } } : {}),
      ...(filter.programId ? { programId: filter.programId } : {}),
    };
    if (filter.centerId || filter.programId) and.push({ enrolments: { some: enrolmentWhere } });

    const rows = await this.db.child.findMany({
      where: { AND: and },
      select: {
        ...childSelect,
        guardianships: { where: { isPrimary: true }, select: { parent: { select: parentSelect } } },
        enrolments: { where: enrolmentWhere, select: contextSelect, orderBy: { startDate: 'desc' } },
      },
      orderBy: [{ firstName: 'asc' }, { code: 'asc' }],
    });
    const states = await compensationStates(this.db, rows.flatMap((r) => r.enrolments.map((e) => e.id)));
    return rows.map((r) => ({
      child: toChild(r),
      primaryGuardian: r.guardianships[0]?.parent ?? null,
      enrolments: r.enrolments.map((e) => toContext(e, states.get(e.id))),
    }));
  }

  findParentByPhone(phoneE164: string): Promise<ParentRecord | null> {
    return this.db.parent.findUnique({ where: { phoneE164 }, select: parentSelect });
  }

  findParent(id: string): Promise<ParentRecord | null> {
    return this.db.parent.findUnique({ where: { id }, select: parentSelect });
  }

  createParent(input: NewParent, createdBy: string): Promise<ParentRecord> {
    return this.db.parent.create({ data: { ...input, createdBy }, select: parentSelect });
  }

  updateParent(id: string, patch: ParentPatch): Promise<ParentRecord> {
    return this.db.parent.update({ where: { id }, data: patch, select: parentSelect });
  }

  async kidsOfParent(parentId: string): Promise<{ id: string; code: string; firstName: string }[]> {
    const rows = await this.db.guardianship.findMany({ where: { parentId }, select: { child: { select: { id: true, code: true, firstName: true } } } });
    return rows.map((r) => r.child);
  }

  async originLead(childId: string): Promise<{ id: string; code: string } | null> {
    const row = await this.db.enrolment.findFirst({ where: { childId, leadId: { not: null } }, select: { lead: { select: { id: true, code: true } } }, orderBy: { createdAt: 'asc' } });
    return row?.lead ?? null;
  }

  async guardiansOf(childId: string): Promise<GuardianLink[]> {
    const rows = await this.db.guardianship.findMany({ where: { childId }, select: { isPrimary: true, canConsent: true, parent: { select: parentSelect } }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] });
    return rows.map((r) => ({ parent: r.parent, isPrimary: r.isPrimary, canConsent: r.canConsent }));
  }

  async link(parentId: string, childId: string, isPrimary: boolean): Promise<void> {
    await this.db.guardianship.create({ data: { parentId, childId, isPrimary } });
  }

  async unlink(parentId: string, childId: string): Promise<void> {
    await this.db.guardianship.delete({ where: { parentId_childId: { parentId, childId } } });
  }

  async setPrimary(childId: string, parentId: string): Promise<void> {
    // The partial unique index allows one primary per kid, so clear first.
    await this.db.guardianship.updateMany({ where: { childId, isPrimary: true }, data: { isPrimary: false } });
    await this.db.guardianship.update({ where: { parentId_childId: { parentId, childId } }, data: { isPrimary: true } });
  }

  addConsent(input: NewConsent, recordedBy: string): Promise<ConsentRecord> {
    return this.db.consent.create({ data: { ...input, recordedBy }, select: consentSelect });
  }

  consentsOf(childId: string): Promise<ConsentRecord[]> {
    return this.db.consent.findMany({ where: { childId }, select: consentSelect, orderBy: { grantedAt: 'asc' } });
  }

  findConsent(id: string): Promise<ConsentRecord | null> {
    return this.db.consent.findUnique({ where: { id }, select: consentSelect });
  }

  async withdrawConsent(id: string, at: Date): Promise<void> {
    await this.db.consent.update({ where: { id }, data: { withdrawnAt: at } });
  }

  async withdrawConsentsOfParent(parentId: string, purpose: ConsentPurpose, at: Date): Promise<void> {
    await this.db.consent.updateMany({ where: { parentId, purpose, withdrawnAt: null }, data: { withdrawnAt: at } });
  }
}

export class PrismaEnrolmentRepository implements EnrolmentRepository {
  constructor(private readonly db: DbClient) {}

  async create(input: NewEnrolment, activatedBy: string): Promise<EnrolmentRecord> {
    const { startDate, firstSessionDate, endDate, ...rest } = input;
    const row = await this.db.enrolment.create({
      data: { ...rest, startDate: isoToDate(startDate), firstSessionDate: isoToDate(firstSessionDate), baseEndDate: isoToDate(endDate), endDate: isoToDate(endDate), activatedBy },
      select: enrolmentSelect,
    });
    return toRecord(row);
  }

  async findById(id: string): Promise<EnrolmentWithContext | null> {
    const row = await this.db.enrolment.findUnique({ where: { id }, select: contextSelect });
    return row ? (await toContexts(this.db, [row]))[0]! : null;
  }

  async forChild(childId: string): Promise<EnrolmentWithContext[]> {
    const rows = await this.db.enrolment.findMany({ where: { childId }, select: contextSelect, orderBy: { startDate: 'desc' } });
    return toContexts(this.db, rows);
  }

  async spansForBatch(batchId: string, range: { from: string; to: string }): Promise<EnrolmentSpanRow[]> {
    const rows = await this.db.enrolment.findMany({
      where: { batchId, firstSessionDate: { lte: isoToDate(range.to) }, endDate: { gte: isoToDate(range.from) } },
      select: { id: true, childId: true, status: true, firstSessionDate: true, endDate: true, withdrawnOn: true },
    });
    return rows.map((r) => ({ ...r, firstSessionDate: dateToIso(r.firstSessionDate), endDate: dateToIso(r.endDate), withdrawnOn: opt(r.withdrawnOn) }));
  }

  async openForBatch(batchId: string, fromDate: string): Promise<EnrolmentWithContext[]> {
    const rows = await this.db.enrolment.findMany({ where: { batchId, status: { in: ['ACTIVE', 'PENDING'] }, endDate: { gte: isoToDate(fromDate) } }, select: contextSelect, orderBy: { startDate: 'asc' } });
    return toContexts(this.db, rows);
  }

  async updateDates(id: string, dates: { firstSessionDate: string; baseEndDate: string; endDate: string }): Promise<void> {
    // The last make-up day moves with the plan's end (a holiday, or its removal).
    await this.db.$executeRaw`UPDATE compensation_credits c SET expires_on = ${dates.endDate}::date + 7 * COALESCE(p.extra_weeks, 0), updated_at = now()
      FROM enrolments e LEFT JOIN membership_plans p ON p.id = e.plan_id
      WHERE e.id = ${id}::uuid AND c.enrolment_id = e.id AND c.status IN ('AVAILABLE', 'USED')`;
    await this.db.enrolment.update({
      where: { id },
      data: { firstSessionDate: isoToDate(dates.firstSessionDate), baseEndDate: isoToDate(dates.baseEndDate), endDate: isoToDate(dates.endDate), version: { increment: 1 } },
    });
    // The kid's compensation classes stay valid for the plan's extra weeks after the new end date (CP-01).
    await this.db.$executeRaw`UPDATE compensation_credits c SET expires_on = e.end_date + COALESCE(p.extra_weeks, 0) * 7, updated_at = now()
      FROM enrolments e LEFT JOIN membership_plans p ON p.id = e.plan_id WHERE e.id = ${id}::uuid AND c.enrolment_id = e.id`;
  }

  async setAgeBandOverride(id: string, reason: string): Promise<void> {
    await this.db.enrolment.update({ where: { id }, data: { ageBandOverrideReason: reason } });
  }

  async withdraw(id: string, details: { withdrawnOn: string; reason: string; version: number }): Promise<boolean> {
    const data = { status: 'WITHDRAWN' as const, withdrawnOn: isoToDate(details.withdrawnOn), withdrawReason: details.reason, version: { increment: 1 } };
    // A renewal cancelled before payment lets go of the earlier term, so that term can be renewed again.
    const pending = await this.db.enrolment.updateMany({ where: { id, version: details.version, status: 'PENDING' }, data: { ...data, renewalOfId: null } });
    if (pending.count === 1) return true;
    const unstarted = await this.db.enrolment.updateMany({ where: { id, version: details.version, status: 'ACTIVE', firstSessionDate: { gt: isoToDate(details.withdrawnOn) } }, data: { ...data, renewalOfId: null } });
    if (unstarted.count === 1) return true;
    return (await this.db.enrolment.updateMany({ where: { id, version: details.version, status: 'ACTIVE' }, data })).count === 1;
  }

  async closeCompensation(id: string, { from, now, reason }: { from: string; now: Date; reason: string }): Promise<number> {
    const day = isoToDate(from);
    const coming = { startAt: { gt: now }, sessionDate: { gte: day } };
    const bookings = await this.db.compensationBooking.updateMany({ where: { status: 'CONFIRMED', credit: { enrolmentId: id }, targetSession: coming }, data: { status: 'CANCELLED', cancelReason: reason } });
    const slots = await this.db.compensationSlotBooking.updateMany({ where: { releasedAt: null, credit: { enrolmentId: id }, slot: { slotDate: { gte: day } } }, data: { releasedAt: now } });
    // Credits of a class already attended (or not yet marked) stay USED; every other one of this plan is closed.
    await this.db.compensationCredit.updateMany({
      where: { enrolmentId: id, status: { in: ['AVAILABLE', 'USED'] }, bookings: { none: { status: { not: 'CANCELLED' } } }, slotBookings: { none: { releasedAt: null } } },
      data: { status: 'EXPIRED' },
    });
    return bookings.count + slots.count;
  }

  async classRecords(id: string) {
    const [marks, bookings, moves] = await Promise.all([
      this.db.attendance.findMany({ where: { enrolmentId: id }, select: { sessionId: true, status: true } }),
      this.db.compensationBooking.findMany({
        where: { credit: { enrolmentId: id }, status: { not: 'CANCELLED' } },
        select: { targetSession: { select: { id: true, sessionDate: true, startAt: true, endAt: true, batch: { select: { name: true, center: { select: { name: true } } } } } } },
      }),
      this.db.classMove.findMany({
        where: { ...LIVE_MOVE, enrolmentId: id },
        select: { fromSessionId: true, toSession: { select: { id: true, sessionDate: true, startAt: true, endAt: true, batch: { select: { name: true, center: { select: { name: true } } } } } } },
      }),
    ]);
    return {
      marks,
      moved: moves.map(({ fromSessionId, toSession: s }) => ({ fromSessionId, sessionId: s.id, startAt: s.startAt, endAt: s.endAt, date: dateToIso(s.sessionDate), batchName: s.batch.name, centerName: s.batch.center.name })),
      compensations: bookings.map(({ targetSession: s }) => ({ sessionId: s.id, startAt: s.startAt, endAt: s.endAt, date: dateToIso(s.sessionDate), batchName: s.batch.name, centerName: s.batch.center.name })),
    };
  }

  async coachesOn(sessionIds: string[]): Promise<Map<string, string[]>> {
    const rows = await this.db.coachAssignment.findMany({
      where: { sessionId: { in: sessionIds }, status: 'ACTIVE' }, orderBy: { role: 'asc' }, select: { sessionId: true, coach: { select: { user: { select: { fullName: true } } } } },
    });
    const names = new Map<string, string[]>();
    for (const r of rows) names.set(r.sessionId, [...(names.get(r.sessionId) ?? []), r.coach.user.fullName]);
    return names;
  }

  async hasPaymentFor(id: string): Promise<boolean> {
    const e = await this.db.enrolment.findUnique({ where: { id }, select: { childId: true, createdAt: true, startDate: true, renewalOf: { select: { startDate: true } } } });
    if (!e) return false;
    const startMonth = new Date(Date.UTC(e.startDate.getUTCFullYear(), e.startDate.getUTCMonth(), 1));
    // The earlier term's payment can cover the month a renewal starts in; it does not pay for the renewal.
    const after = e.renewalOf ? { gt: e.renewalOf.startDate } : {};
    const count = await this.db.payment.count({
      where: { childId: e.childId, status: 'PAID', OR: [{ createdAt: { gte: e.createdAt } }, { periodFrom: { lte: startMonth, ...after }, periodTo: { gte: startMonth } }] },
    });
    return count > 0;
  }

  async activate(id: string, details: { firstSessionDate: string; endDate: string; activatedBy: string }): Promise<boolean> {
    const result = await this.db.enrolment.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status: 'ACTIVE', firstSessionDate: isoToDate(details.firstSessionDate), baseEndDate: isoToDate(details.endDate), endDate: isoToDate(details.endDate),
        activatedBy: details.activatedBy, activatedAt: new Date(), version: { increment: 1 },
      },
    });
    return result.count === 1;
  }
}
