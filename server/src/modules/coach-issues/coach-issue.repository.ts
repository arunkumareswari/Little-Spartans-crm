import type { Prisma } from '@prisma/client';
import type { DbClient } from '../../lib/prisma.js';
import type { CoachIssueFilter, CoachIssueStatus, CoachIssueView, NewCoachIssue } from './coach-issue.types.js';

/** Persistence of faculty issues. Services depend on this interface, not on Prisma. */
export interface CoachIssueRepository {
  list(filter: CoachIssueFilter): Promise<CoachIssueView[]>;
  find(id: string): Promise<{ id: string; status: CoachIssueStatus } | null>;
  create(input: NewCoachIssue): Promise<string>;
  resolve(id: string, input: { resolvedBy: string; resolvedAt: Date; resolutionNote: string }): Promise<void>;
}

const select = {
  id: true, type: true, priority: true, description: true, status: true, createdAt: true, resolvedAt: true, resolutionNote: true,
  coach: { select: { id: true, code: true, user: { select: { fullName: true } } } },
  center: { select: { id: true, name: true } },
  reporter: { select: { fullName: true } },
  resolver: { select: { fullName: true } },
} as const satisfies Prisma.CoachIssueSelect;

type Row = Prisma.CoachIssueGetPayload<{ select: typeof select }>;
const toView = (r: Row): CoachIssueView => ({
  id: r.id, type: r.type, priority: r.priority, description: r.description, status: r.status, createdAt: r.createdAt,
  coach: { id: r.coach.id, code: r.coach.code, name: r.coach.user.fullName },
  center: r.center,
  reportedByName: r.reporter.fullName,
  resolvedByName: r.resolver?.fullName ?? null,
  resolvedAt: r.resolvedAt,
  resolutionNote: r.resolutionNote,
});

export class PrismaCoachIssueRepository implements CoachIssueRepository {
  constructor(private readonly db: DbClient) {}

  async list(f: CoachIssueFilter): Promise<CoachIssueView[]> {
    const rows = await this.db.coachIssue.findMany({
      where: { ...(f.status ? { status: f.status } : {}), ...(f.coachId ? { coachId: f.coachId } : {}) },
      select,
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    return rows.map(toView);
  }

  async find(id: string) {
    return this.db.coachIssue.findUnique({ where: { id }, select: { id: true, status: true } });
  }

  async create(input: NewCoachIssue): Promise<string> {
    return (await this.db.coachIssue.create({ data: input, select: { id: true } })).id;
  }

  async resolve(id: string, input: { resolvedBy: string; resolvedAt: Date; resolutionNote: string }): Promise<void> {
    await this.db.coachIssue.update({ where: { id }, data: { ...input, status: 'RESOLVED' } });
  }
}
