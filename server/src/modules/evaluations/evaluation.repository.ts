import type { Prisma } from '@prisma/client';
import { isoToDate } from '../../lib/time-ist.js';
import type { DbClient } from '../../lib/prisma.js';
import type { EvaluationFilter, EvaluationStatus, EvaluationTexts, EvaluationView, ScoreInput, SkillView } from './evaluation.types.js';

/** Persistence of quarterly evaluations and the skills they ask about. Services depend on this interface, not on Prisma. */
export interface EvaluationRepository {
  listSkills(activeOnly: boolean): Promise<SkillView[]>;
  findSkill(id: string): Promise<SkillView | null>;
  skillNameTaken(name: string, exceptId?: string): Promise<boolean>;
  createSkill(input: { name: string; description: string | null }): Promise<string>;
  updateSkill(id: string, patch: { name?: string; description?: string | null; sequence?: number; status?: 'ACTIVE' | 'INACTIVE' }): Promise<void>;

  findById(id: string): Promise<EvaluationView | null>;
  findOne(childId: string, period: string): Promise<EvaluationView | null>;
  list(filter: EvaluationFilter): Promise<EvaluationView[]>;
  create(input: { childId: string; batchId: string; coachId: string; period: string; texts: EvaluationTexts; status: EvaluationStatus; submittedAt: Date | null; scores: ScoreInput[] }): Promise<string>;
  /** A coach's save: replaces the texts and the whole set of scores. */
  rewrite(id: string, input: { texts: EvaluationTexts; status: EvaluationStatus; submittedAt: Date | null; batchId: string; scores: ScoreInput[] }): Promise<void>;
  /** The Super Coach's decision. `finals` fills `final_rating` per skill (CONFIRM only). */
  review(id: string, input: { status: 'CONFIRMED' | 'RETURNED'; overall: number | null; finals: Array<{ skillId: string; rating: number }>; reviewedBy: string; reviewedAt: Date; note: string | null }): Promise<void>;

  /** The child is on an ACTIVE enrolment in the batch. */
  isEnrolled(childId: string, batchId: string): Promise<boolean>;
  /** The coach has a live assignment on a session of the batch inside the dates. */
  teachesBatch(coachId: string, batchId: string, from: string, to: string): Promise<boolean>;
  /** Children on ACTIVE enrolments in the batches the coach is assigned to inside the dates. */
  responsibleChildIds(coachId: string, from: string, to: string): Promise<string[]>;
}

const select = {
  id: true, period: true, status: true, version: true, strengths: true, improvementAreas: true, nextSessionFocus: true, coachObservation: true,
  overall: true, submittedAt: true, reviewedAt: true, reviewNote: true, updatedAt: true,
  child: { select: { id: true, code: true, firstName: true, lastName: true } },
  batch: { select: { id: true, name: true, center: { select: { name: true } }, program: { select: { name: true } } } },
  coach: { select: { id: true, user: { select: { fullName: true } } } },
  reviewer: { select: { fullName: true } },
  scores: { select: { skillId: true, coachRating: true, finalRating: true, notes: true, skill: { select: { name: true, sequence: true } } } },
} as const satisfies Prisma.ChildEvaluationSelect;

type Row = Prisma.ChildEvaluationGetPayload<{ select: typeof select }>;

const toView = (r: Row): EvaluationView => ({
  id: r.id, period: r.period, status: r.status, version: r.version,
  child: { id: r.child.id, code: r.child.code, name: [r.child.firstName, r.child.lastName].filter(Boolean).join(' ') },
  batch: { id: r.batch.id, name: r.batch.name, centerName: r.batch.center.name, programName: r.batch.program.name }, coach: { id: r.coach.id, name: r.coach.user.fullName },
  strengths: r.strengths, improvementAreas: r.improvementAreas, nextSessionFocus: r.nextSessionFocus, coachObservation: r.coachObservation,
  overall: r.overall === null ? null : Number(r.overall), submittedAt: r.submittedAt, reviewedAt: r.reviewedAt, reviewNote: r.reviewNote,
  reviewedByName: r.reviewer?.fullName ?? null, updatedAt: r.updatedAt,
  scores: [...r.scores].sort((a, b) => a.skill.sequence - b.skill.sequence).map((s) => ({ skillId: s.skillId, skillName: s.skill.name, coachRating: s.coachRating, finalRating: s.finalRating, notes: s.notes })),
});

const scoreRows = (scores: ScoreInput[]) => scores.map((s) => ({ skillId: s.skillId, coachRating: s.coachRating, notes: s.notes }));

export class PrismaEvaluationRepository implements EvaluationRepository {
  constructor(private readonly db: DbClient) {}

  async listSkills(activeOnly: boolean): Promise<SkillView[]> {
    return this.db.evaluationSkill.findMany({ where: activeOnly ? { status: 'ACTIVE' } : {}, orderBy: [{ sequence: 'asc' }, { name: 'asc' }], select: { id: true, name: true, description: true, sequence: true, status: true } });
  }

  async findSkill(id: string): Promise<SkillView | null> {
    return this.db.evaluationSkill.findUnique({ where: { id }, select: { id: true, name: true, description: true, sequence: true, status: true } });
  }

  async skillNameTaken(name: string, exceptId?: string): Promise<boolean> {
    const hit = await this.db.evaluationSkill.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
    return hit !== null;
  }

  async createSkill(input: { name: string; description: string | null }): Promise<string> {
    const last = await this.db.evaluationSkill.aggregate({ _max: { sequence: true } });
    const row = await this.db.evaluationSkill.create({ data: { ...input, sequence: (last._max.sequence ?? 0) + 1 }, select: { id: true } });
    return row.id;
  }

  async updateSkill(id: string, patch: { name?: string; description?: string | null; sequence?: number; status?: 'ACTIVE' | 'INACTIVE' }): Promise<void> {
    await this.db.evaluationSkill.update({ where: { id }, data: patch });
  }

  async findById(id: string): Promise<EvaluationView | null> {
    const row = await this.db.childEvaluation.findUnique({ where: { id }, select });
    return row ? toView(row) : null;
  }

  async findOne(childId: string, period: string): Promise<EvaluationView | null> {
    const row = await this.db.childEvaluation.findUnique({ where: { childId_period: { childId, period } }, select });
    return row ? toView(row) : null;
  }

  async list(f: EvaluationFilter): Promise<EvaluationView[]> {
    const rows = await this.db.childEvaluation.findMany({
      where: {
        ...(f.period ? { period: f.period } : {}), ...(f.batchId ? { batchId: f.batchId } : {}), ...(f.childId ? { childId: f.childId } : {}),
        ...(f.coachId ? { coachId: f.coachId } : {}), ...(f.status ? { status: f.status } : {}),
      },
      select,
      orderBy: [{ period: 'desc' }, { updatedAt: 'desc' }],
    });
    return rows.map(toView);
  }

  async create(input: { childId: string; batchId: string; coachId: string; period: string; texts: EvaluationTexts; status: EvaluationStatus; submittedAt: Date | null; scores: ScoreInput[] }): Promise<string> {
    const row = await this.db.childEvaluation.create({
      data: { childId: input.childId, batchId: input.batchId, coachId: input.coachId, period: input.period, status: input.status, submittedAt: input.submittedAt, ...input.texts, scores: { create: scoreRows(input.scores) } },
      select: { id: true },
    });
    return row.id;
  }

  async rewrite(id: string, input: { texts: EvaluationTexts; status: EvaluationStatus; submittedAt: Date | null; batchId: string; scores: ScoreInput[] }): Promise<void> {
    await this.db.childEvaluationScore.deleteMany({ where: { evaluationId: id } });
    await this.db.childEvaluation.update({
      where: { id },
      data: { ...input.texts, status: input.status, submittedAt: input.submittedAt, batchId: input.batchId, reviewNote: null, version: { increment: 1 }, scores: { create: scoreRows(input.scores) } },
    });
  }

  async review(id: string, input: { status: 'CONFIRMED' | 'RETURNED'; overall: number | null; finals: Array<{ skillId: string; rating: number }>; reviewedBy: string; reviewedAt: Date; note: string | null }): Promise<void> {
    for (const f of input.finals) await this.db.childEvaluationScore.update({ where: { evaluationId_skillId: { evaluationId: id, skillId: f.skillId } }, data: { finalRating: f.rating } });
    await this.db.childEvaluation.update({
      where: { id },
      data: { status: input.status, overall: input.overall, reviewedBy: input.reviewedBy, reviewedAt: input.reviewedAt, reviewNote: input.note, version: { increment: 1 } },
    });
  }

  async isEnrolled(childId: string, batchId: string): Promise<boolean> {
    return (await this.db.enrolment.count({ where: { childId, batchId, status: 'ACTIVE' } })) > 0;
  }

  async teachesBatch(coachId: string, batchId: string, from: string, to: string): Promise<boolean> {
    const hit = await this.db.coachAssignment.findFirst({
      where: { coachId, status: 'ACTIVE', session: { batchId, sessionDate: { gte: isoToDate(from), lte: isoToDate(to) } } },
      select: { id: true },
    });
    return hit !== null;
  }

  async responsibleChildIds(coachId: string, from: string, to: string): Promise<string[]> {
    const rows = await this.db.enrolment.findMany({
      where: { status: 'ACTIVE', batch: { sessions: { some: { sessionDate: { gte: isoToDate(from), lte: isoToDate(to) }, assignments: { some: { coachId, status: 'ACTIVE' } } } } } },
      select: { childId: true },
      distinct: ['childId'],
    });
    return rows.map((r) => r.childId);
  }
}
