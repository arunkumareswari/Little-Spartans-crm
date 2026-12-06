import type { Prisma } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';
import type { CoachRatingFilter, CoachRatingView } from './coach-rating.types.js';

/** Persistence of coach ratings. Services depend on this interface, not on Prisma. */
export interface CoachRatingRepository {
  list(filter: CoachRatingFilter): Promise<CoachRatingView[]>;
  find(coachId: string, period: string): Promise<{ id: string; overall: number; note: string | null } | null>;
  create(input: { coachId: string; period: string; overall: number; note: string | null; ratedBy: string; visibleToCoachAt: Date }): Promise<string>;
  update(id: string, input: { overall: number; note: string | null; ratedBy: string }): Promise<void>;
}

const select = {
  id: true, period: true, overall: true, note: true, updatedAt: true, visibleToCoachAt: true,
  coach: { select: { id: true, code: true, user: { select: { fullName: true } } } },
} as const satisfies Prisma.CoachRatingSelect;

type Row = Prisma.CoachRatingGetPayload<{ select: typeof select }>;
const toView = (r: Row): CoachRatingView => ({
  id: r.id, period: r.period, overall: Number(r.overall), note: r.note, updatedAt: r.updatedAt, visibleToCoach: r.visibleToCoachAt !== null,
  coach: { id: r.coach.id, code: r.coach.code, name: r.coach.user.fullName },
});

export class PrismaCoachRatingRepository implements CoachRatingRepository {
  constructor(private readonly db: DbClient) {}

  async list(f: CoachRatingFilter): Promise<CoachRatingView[]> {
    const rows = await this.db.coachRating.findMany({
      where: { ...(f.coachId ? { coachId: f.coachId } : {}), ...(f.period ? { period: f.period } : {}), ...(f.visibleOnly ? { visibleToCoachAt: { not: null } } : {}) },
      select,
      orderBy: [{ period: 'desc' }, { updatedAt: 'desc' }],
    });
    return rows.map(toView);
  }

  async find(coachId: string, period: string) {
    const r = await this.db.coachRating.findUnique({ where: { coachId_period: { coachId, period } } });
    return r ? { id: r.id, overall: Number(r.overall), note: r.note } : null;
  }

  async create(input: { coachId: string; period: string; overall: number; note: string | null; ratedBy: string; visibleToCoachAt: Date }): Promise<string> {
    const row = await this.db.coachRating.create({ data: input, select: { id: true } });
    return row.id;
  }

  async update(id: string, input: { overall: number; note: string | null; ratedBy: string }): Promise<void> {
    await this.db.coachRating.update({ where: { id }, data: input });
  }
}
