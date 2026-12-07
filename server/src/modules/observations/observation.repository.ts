import type { Prisma } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { DimensionView, ObservationFilter, ObservationView, PointView } from './observation.types.js';

/** Persistence of development dimensions, observation lines and the observations coaches submit. */
export interface ObservationRepository {
  listDimensions(activeOnly: boolean): Promise<DimensionView[]>;
  findDimension(id: string): Promise<DimensionView | null>;
  dimensionNameTaken(name: string, exceptId?: string): Promise<boolean>;
  createDimension(name: string): Promise<string>;
  updateDimension(id: string, patch: { name?: string; sequence?: number; status?: 'ACTIVE' | 'INACTIVE' }): Promise<void>;

  listPoints(activeOnly: boolean): Promise<PointView[]>;
  findPoint(id: string): Promise<PointView | null>;
  pointTextTaken(text: string, exceptId?: string): Promise<boolean>;
  createPoint(text: string): Promise<string>;
  updatePoint(id: string, patch: { text?: string; sequence?: number; status?: 'ACTIVE' | 'INACTIVE' }): Promise<void>;

  hasOpen(childId: string): Promise<boolean>;
  create(input: { childId: string; batchId: string; coachId: string; assessedOn: string; keyObservations: string[]; coachNotes: string | null; submittedAt: Date; scores: Array<{ dimensionId: string; score: number }> }): Promise<string>;
  findById(id: string): Promise<ObservationView | null>;
  list(filter: ObservationFilter): Promise<ObservationView[]>;
  /** The confirmed observations of a child, newest first. */
  confirmedOf(childId: string, take: number): Promise<ObservationView[]>;
  review(id: string, input: { status: 'CONFIRMED' | 'RETURNED' | 'REJECTED'; reviewedBy: string; reviewedAt: Date; note: string | null }): Promise<void>;
}

const select = {
  id: true, status: true, assessedOn: true, keyObservations: true, coachNotes: true, submittedAt: true, reviewedAt: true, reviewNote: true,
  child: { select: { id: true, code: true, firstName: true, lastName: true } },
  batch: { select: { id: true, name: true, center: { select: { name: true } }, program: { select: { name: true } } } },
  coach: { select: { id: true, user: { select: { fullName: true } } } },
  reviewer: { select: { fullName: true } },
  scores: { select: { dimensionId: true, score: true, dimension: { select: { name: true, sequence: true } } } },
} as const satisfies Prisma.ChildObservationSelect;

const toView = (r: Prisma.ChildObservationGetPayload<{ select: typeof select }>): ObservationView => ({
  id: r.id, status: r.status,
  child: { id: r.child.id, code: r.child.code, name: [r.child.firstName, r.child.lastName].filter(Boolean).join(' ') },
  batch: { id: r.batch.id, name: r.batch.name, centerName: r.batch.center.name, programName: r.batch.program.name },
  coach: { id: r.coach.id, name: r.coach.user.fullName },
  assessedOn: dateToIso(r.assessedOn), keyObservations: r.keyObservations, coachNotes: r.coachNotes,
  scores: [...r.scores].sort((a, b) => a.dimension.sequence - b.dimension.sequence).map((s) => ({ dimensionId: s.dimensionId, dimensionName: s.dimension.name, score: s.score })),
  submittedAt: r.submittedAt, reviewedAt: r.reviewedAt, reviewedByName: r.reviewer?.fullName ?? null, reviewNote: r.reviewNote,
});

export class PrismaObservationRepository implements ObservationRepository {
  constructor(private readonly db: DbClient) {}

  async listDimensions(activeOnly: boolean): Promise<DimensionView[]> {
    return this.db.developmentDimension.findMany({ where: activeOnly ? { status: 'ACTIVE' } : {}, orderBy: [{ sequence: 'asc' }, { name: 'asc' }], select: { id: true, name: true, sequence: true, status: true } });
  }

  async findDimension(id: string): Promise<DimensionView | null> {
    return this.db.developmentDimension.findUnique({ where: { id }, select: { id: true, name: true, sequence: true, status: true } });
  }

  async dimensionNameTaken(name: string, exceptId?: string): Promise<boolean> {
    return (await this.db.developmentDimension.count({ where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) } })) > 0;
  }

  async createDimension(name: string): Promise<string> {
    const last = await this.db.developmentDimension.aggregate({ _max: { sequence: true } });
    return (await this.db.developmentDimension.create({ data: { name, sequence: (last._max.sequence ?? 0) + 1 }, select: { id: true } })).id;
  }

  async updateDimension(id: string, patch: { name?: string; sequence?: number; status?: 'ACTIVE' | 'INACTIVE' }): Promise<void> {
    await this.db.developmentDimension.update({ where: { id }, data: patch });
  }

  async listPoints(activeOnly: boolean): Promise<PointView[]> {
    return this.db.observationPoint.findMany({ where: activeOnly ? { status: 'ACTIVE' } : {}, orderBy: [{ sequence: 'asc' }, { text: 'asc' }], select: { id: true, text: true, sequence: true, status: true } });
  }

  async findPoint(id: string): Promise<PointView | null> {
    return this.db.observationPoint.findUnique({ where: { id }, select: { id: true, text: true, sequence: true, status: true } });
  }

  async pointTextTaken(text: string, exceptId?: string): Promise<boolean> {
    return (await this.db.observationPoint.count({ where: { text: { equals: text, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) } })) > 0;
  }

  async createPoint(text: string): Promise<string> {
    const last = await this.db.observationPoint.aggregate({ _max: { sequence: true } });
    return (await this.db.observationPoint.create({ data: { text, sequence: (last._max.sequence ?? 0) + 1 }, select: { id: true } })).id;
  }

  async updatePoint(id: string, patch: { text?: string; sequence?: number; status?: 'ACTIVE' | 'INACTIVE' }): Promise<void> {
    await this.db.observationPoint.update({ where: { id }, data: patch });
  }

  async hasOpen(childId: string): Promise<boolean> {
    return (await this.db.childObservation.count({ where: { childId, status: 'SUBMITTED' } })) > 0;
  }

  async create(input: { childId: string; batchId: string; coachId: string; assessedOn: string; keyObservations: string[]; coachNotes: string | null; submittedAt: Date; scores: Array<{ dimensionId: string; score: number }> }): Promise<string> {
    const row = await this.db.childObservation.create({
      data: { childId: input.childId, batchId: input.batchId, coachId: input.coachId, assessedOn: isoToDate(input.assessedOn), keyObservations: input.keyObservations, coachNotes: input.coachNotes, submittedAt: input.submittedAt, scores: { create: input.scores } },
      select: { id: true },
    });
    return row.id;
  }

  async findById(id: string): Promise<ObservationView | null> {
    const r = await this.db.childObservation.findUnique({ where: { id }, select });
    return r ? toView(r) : null;
  }

  async list(f: ObservationFilter): Promise<ObservationView[]> {
    const rows = await this.db.childObservation.findMany({
      where: { ...(f.status ? { status: f.status } : {}), ...(f.childId ? { childId: f.childId } : {}), ...(f.coachId ? { coachId: f.coachId } : {}) },
      select, orderBy: { submittedAt: 'desc' }, take: 500,
    });
    return rows.map(toView);
  }

  async confirmedOf(childId: string, take: number): Promise<ObservationView[]> {
    const rows = await this.db.childObservation.findMany({ where: { childId, status: 'CONFIRMED' }, select, orderBy: [{ assessedOn: 'desc' }, { reviewedAt: 'desc' }], take });
    return rows.map(toView);
  }

  async review(id: string, input: { status: 'CONFIRMED' | 'RETURNED' | 'REJECTED'; reviewedBy: string; reviewedAt: Date; note: string | null }): Promise<void> {
    await this.db.childObservation.update({ where: { id }, data: { status: input.status, reviewedBy: input.reviewedBy, reviewedAt: input.reviewedAt, reviewNote: input.note } });
  }
}
