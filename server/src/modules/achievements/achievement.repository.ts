import type { Prisma } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { AchievementFilter, AchievementKind, AchievementStatus, AchievementView, BadgeInput, BadgeView, MilestoneInput, MilestoneView } from './achievement.types.js';

interface ActiveBatch {
  batchId: string;
  programId: string;
}

/** Persistence of badges, milestones, progress and the achievements coaches submit. */
export interface AchievementRepository {
  listBadges(filter: { programId?: string | undefined; activeOnly: boolean }): Promise<BadgeView[]>;
  findBadge(id: string): Promise<BadgeView | null>;
  badgeNameTaken(programId: string, name: string, exceptId?: string): Promise<boolean>;
  createBadge(input: BadgeInput): Promise<string>;
  updateBadge(id: string, patch: Partial<Omit<BadgeInput, 'programId'>> & { status?: 'ACTIVE' | 'INACTIVE'; sequence?: number }): Promise<void>;

  /** With a program: that program's milestones and the ones for every program. */
  listMilestones(filter: { programId?: string | undefined; activeOnly: boolean }): Promise<MilestoneView[]>;
  findMilestone(id: string): Promise<MilestoneView | null>;
  createMilestone(input: MilestoneInput): Promise<string>;
  updateMilestone(id: string, patch: Partial<Omit<MilestoneInput, 'programId'>> & { status?: 'ACTIVE' | 'INACTIVE' }): Promise<void>;

  child(id: string): Promise<{ id: string; code: string; name: string } | null>;
  /** Active enrolments of the child, with each batch's program. */
  activeBatches(childId: string): Promise<ActiveBatch[]>;
  batchProgram(batchId: string): Promise<string | null>;

  progressOf(childId: string): Promise<Array<{ badgeId: string; progressPct: number }>>;
  setProgress(childId: string, badgeId: string, progressPct: number, by: string): Promise<void>;

  /** Submissions of the child that count: open or confirmed. */
  standingFor(childId: string): Promise<Array<{ kind: AchievementKind; badgeId: string | null; milestoneId: string | null; status: AchievementStatus; reviewedAt: Date | null; submittedAt: Date; demonstrated: string[]; coachName: string; reviewerName: string | null }>>;
  hasStanding(childId: string, kind: AchievementKind, itemId: string, status: AchievementStatus): Promise<boolean>;
  create(input: { kind: AchievementKind; childId: string; badgeId: string | null; milestoneId: string | null; batchId: string; coachId: string; sessionDate: string; evidenceNotes: string | null; demonstrated: string[]; submittedAt: Date }): Promise<string>;
  findAchievement(id: string): Promise<AchievementView | null>;
  listAchievements(filter: AchievementFilter): Promise<AchievementView[]>;
  review(id: string, input: { status: 'CONFIRMED' | 'RETURNED' | 'REJECTED'; reviewedBy: string; reviewedAt: Date; note: string | null }): Promise<void>;
}

const badgeSelect = {
  id: true, programId: true, name: true, category: true, description: true, rubricCriteria: true, ageGroup: true, iconType: true, color: true, demonstrates: true, sequence: true, status: true,
  program: { select: { name: true } },
} as const satisfies Prisma.BadgeSelect;
const toBadge = (r: Prisma.BadgeGetPayload<{ select: typeof badgeSelect }>): BadgeView => ({
  id: r.id, programId: r.programId, programName: r.program.name, name: r.name, category: r.category, description: r.description, rubricCriteria: r.rubricCriteria,
  ageGroup: r.ageGroup, iconType: r.iconType, color: r.color, demonstrates: r.demonstrates, sequence: r.sequence, status: r.status,
});

const milestoneSelect = {
  id: true, programId: true, title: true, category: true, description: true, ageGroup: true, iconType: true, status: true, program: { select: { name: true } },
} as const satisfies Prisma.MilestoneSelect;
const toMilestone = (r: Prisma.MilestoneGetPayload<{ select: typeof milestoneSelect }>): MilestoneView => ({
  id: r.id, programId: r.programId, programName: r.program?.name ?? null, title: r.title, category: r.category, description: r.description, ageGroup: r.ageGroup, iconType: r.iconType, status: r.status,
});

const achievementSelect = {
  id: true, kind: true, status: true, sessionDate: true, evidenceNotes: true, demonstrated: true, submittedAt: true, reviewedAt: true, reviewNote: true,
  child: { select: { id: true, code: true, firstName: true, lastName: true } },
  batch: { select: { id: true, name: true, center: { select: { name: true } }, program: { select: { name: true } } } },
  coach: { select: { id: true, user: { select: { fullName: true } } } },
  badge: { select: { id: true, name: true, category: true, iconType: true } },
  milestone: { select: { id: true, title: true, category: true, iconType: true } },
  reviewer: { select: { fullName: true } },
} as const satisfies Prisma.ChildAchievementSelect;
const toAchievement = (r: Prisma.ChildAchievementGetPayload<{ select: typeof achievementSelect }>): AchievementView => ({
  id: r.id, kind: r.kind, status: r.status,
  child: { id: r.child.id, code: r.child.code, name: [r.child.firstName, r.child.lastName].filter(Boolean).join(' ') },
  batch: { id: r.batch.id, name: r.batch.name, centerName: r.batch.center.name, programName: r.batch.program.name },
  coach: { id: r.coach.id, name: r.coach.user.fullName },
  item: r.badge ? { id: r.badge.id, name: r.badge.name, category: r.badge.category, iconType: r.badge.iconType } : { id: r.milestone!.id, name: r.milestone!.title, category: r.milestone!.category, iconType: r.milestone!.iconType },
  sessionDate: dateToIso(r.sessionDate), evidenceNotes: r.evidenceNotes, demonstrated: r.demonstrated, submittedAt: r.submittedAt, reviewedAt: r.reviewedAt,
  reviewedByName: r.reviewer?.fullName ?? null, reviewNote: r.reviewNote,
});

export class PrismaAchievementRepository implements AchievementRepository {
  constructor(private readonly db: DbClient) {}

  async listBadges(f: { programId?: string | undefined; activeOnly: boolean }): Promise<BadgeView[]> {
    const rows = await this.db.badge.findMany({ where: { ...(f.programId ? { programId: f.programId } : {}), ...(f.activeOnly ? { status: 'ACTIVE' } : {}) }, select: badgeSelect, orderBy: [{ program: { name: 'asc' } }, { sequence: 'asc' }, { name: 'asc' }] });
    return rows.map(toBadge);
  }

  async findBadge(id: string): Promise<BadgeView | null> {
    const r = await this.db.badge.findUnique({ where: { id }, select: badgeSelect });
    return r ? toBadge(r) : null;
  }

  async badgeNameTaken(programId: string, name: string, exceptId?: string): Promise<boolean> {
    return (await this.db.badge.count({ where: { programId, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) } })) > 0;
  }

  async createBadge(input: BadgeInput): Promise<string> {
    const last = await this.db.badge.aggregate({ where: { programId: input.programId }, _max: { sequence: true } });
    const row = await this.db.badge.create({ data: { ...input, sequence: (last._max.sequence ?? 0) + 1 }, select: { id: true } });
    return row.id;
  }

  async updateBadge(id: string, patch: Partial<Omit<BadgeInput, 'programId'>> & { status?: 'ACTIVE' | 'INACTIVE'; sequence?: number }): Promise<void> {
    await this.db.badge.update({ where: { id }, data: patch });
  }

  async listMilestones(f: { programId?: string | undefined; activeOnly: boolean }): Promise<MilestoneView[]> {
    const rows = await this.db.milestone.findMany({
      where: { ...(f.programId ? { OR: [{ programId: f.programId }, { programId: null }] } : {}), ...(f.activeOnly ? { status: 'ACTIVE' } : {}) },
      select: milestoneSelect,
      orderBy: [{ category: 'asc' }, { title: 'asc' }],
    });
    return rows.map(toMilestone);
  }

  async findMilestone(id: string): Promise<MilestoneView | null> {
    const r = await this.db.milestone.findUnique({ where: { id }, select: milestoneSelect });
    return r ? toMilestone(r) : null;
  }

  async createMilestone(input: MilestoneInput): Promise<string> {
    const row = await this.db.milestone.create({ data: input, select: { id: true } });
    return row.id;
  }

  async updateMilestone(id: string, patch: Partial<Omit<MilestoneInput, 'programId'>> & { status?: 'ACTIVE' | 'INACTIVE' }): Promise<void> {
    await this.db.milestone.update({ where: { id }, data: patch });
  }

  async child(id: string): Promise<{ id: string; code: string; name: string } | null> {
    const c = await this.db.child.findUnique({ where: { id }, select: { id: true, code: true, firstName: true, lastName: true } });
    return c ? { id: c.id, code: c.code, name: [c.firstName, c.lastName].filter(Boolean).join(' ') } : null;
  }

  async activeBatches(childId: string): Promise<ActiveBatch[]> {
    const rows = await this.db.enrolment.findMany({ where: { childId, status: 'ACTIVE' }, select: { batchId: true, programId: true } });
    return rows;
  }

  async batchProgram(batchId: string): Promise<string | null> {
    return (await this.db.batch.findUnique({ where: { id: batchId }, select: { programId: true } }))?.programId ?? null;
  }

  async progressOf(childId: string): Promise<Array<{ badgeId: string; progressPct: number }>> {
    return this.db.childBadgeProgress.findMany({ where: { childId }, select: { badgeId: true, progressPct: true } });
  }

  async setProgress(childId: string, badgeId: string, progressPct: number, by: string): Promise<void> {
    await this.db.childBadgeProgress.upsert({ where: { childId_badgeId: { childId, badgeId } }, create: { childId, badgeId, progressPct, updatedBy: by }, update: { progressPct, updatedBy: by } });
  }

  async standingFor(childId: string) {
    const rows = await this.db.childAchievement.findMany({
      where: { childId, status: { in: ['SUBMITTED', 'CONFIRMED'] } },
      select: { kind: true, badgeId: true, milestoneId: true, status: true, reviewedAt: true, submittedAt: true, demonstrated: true, coach: { select: { user: { select: { fullName: true } } } }, reviewer: { select: { fullName: true } } },
    });
    return rows.map(({ coach, reviewer, ...r }) => ({ ...r, coachName: coach.user.fullName, reviewerName: reviewer?.fullName ?? null }));
  }

  async hasStanding(childId: string, kind: AchievementKind, itemId: string, status: AchievementStatus): Promise<boolean> {
    return (await this.db.childAchievement.count({ where: { childId, status, ...(kind === 'BADGE' ? { badgeId: itemId } : { milestoneId: itemId }) } })) > 0;
  }

  async create(input: { kind: AchievementKind; childId: string; badgeId: string | null; milestoneId: string | null; batchId: string; coachId: string; sessionDate: string; evidenceNotes: string | null; demonstrated: string[]; submittedAt: Date }): Promise<string> {
    const row = await this.db.childAchievement.create({ data: { ...input, sessionDate: isoToDate(input.sessionDate) }, select: { id: true } });
    return row.id;
  }

  async findAchievement(id: string): Promise<AchievementView | null> {
    const r = await this.db.childAchievement.findUnique({ where: { id }, select: achievementSelect });
    return r ? toAchievement(r) : null;
  }

  async listAchievements(f: AchievementFilter): Promise<AchievementView[]> {
    const rows = await this.db.childAchievement.findMany({
      where: { ...(f.status ? { status: f.status } : {}), ...(f.childId ? { childId: f.childId } : {}), ...(f.kind ? { kind: f.kind } : {}), ...(f.coachId ? { coachId: f.coachId } : {}) },
      select: achievementSelect,
      orderBy: { submittedAt: 'desc' },
      take: 500,
    });
    return rows.map(toAchievement);
  }

  async review(id: string, input: { status: 'CONFIRMED' | 'RETURNED' | 'REJECTED'; reviewedBy: string; reviewedAt: Date; note: string | null }): Promise<void> {
    await this.db.childAchievement.update({ where: { id }, data: { status: input.status, reviewedBy: input.reviewedBy, reviewedAt: input.reviewedAt, reviewNote: input.note } });
  }
}
