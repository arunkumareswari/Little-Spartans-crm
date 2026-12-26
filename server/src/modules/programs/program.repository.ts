import type { Prisma, ProgramFamily, RecordStatus } from '@prisma/client';
import type { Page, PaginationQuery } from '../../core/pagination.js';
import type { DbClient } from '../../lib/prisma.js';

export interface Program {
  id: string;
  name: string;
  family: ProgramFamily;
  minAgeMonths: number;
  maxAgeMonths: number;
  defaultSessionsTotal: number;
  termWeeks: number;
  sessionsPerWeek: number;
  /** Plans sold for this program; empty = every plan. */
  planIds: string[];
  descriptionMd: string | null;
  philosophyMd: string | null;
  structureMd: string | null;
  category: string | null;
  skillLevel: string | null;
  programType: string | null;
  durationLabel: string | null;
  ageLabel: string | null;
  highlights: string[];
  objectives: string[];
  coverImage: string | null;
  centerIds: string[];
  status: RecordStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProgramInput {
  name: string;
  family: ProgramFamily;
  minAgeMonths: number;
  maxAgeMonths: number;
  defaultSessionsTotal?: number | undefined;
  termWeeks?: number | undefined;
  sessionsPerWeek?: number | undefined;
  planIds?: string[] | undefined;
  descriptionMd?: string | null | undefined;
  philosophyMd?: string | null | undefined;
  structureMd?: string | null | undefined;
  category?: string | null | undefined;
  skillLevel?: string | null | undefined;
  programType?: string | null | undefined;
  durationLabel?: string | null | undefined;
  ageLabel?: string | null | undefined;
  highlights?: string[] | undefined;
  objectives?: string[] | undefined;
  coverImage?: string | null | undefined;
  centerIds?: string[] | undefined;
  status?: RecordStatus | undefined;
}

export interface ProgramFilter extends PaginationQuery {
  status?: RecordStatus | undefined;
  family?: ProgramFamily | undefined;
  /** Only programs whose age band contains this age (used for demo/comp booking). */
  ageMonths?: number | undefined;
}

export interface ProgramRepository {
  list(filter: ProgramFilter): Promise<Page<Program>>;
  findById(id: string): Promise<Program | null>;
  findByName(name: string): Promise<Program | null>;
  create(input: ProgramInput, createdBy: string): Promise<Program>;
  update(id: string, input: Partial<ProgramInput>): Promise<Program>;
  softDelete(id: string, at: Date): Promise<void>;
}

const select = {
  id: true, name: true, family: true, minAgeMonths: true, maxAgeMonths: true,
  defaultSessionsTotal: true, termWeeks: true, sessionsPerWeek: true, planIds: true, descriptionMd: true, philosophyMd: true,
  structureMd: true, category: true, skillLevel: true, programType: true, durationLabel: true, ageLabel: true,
  highlights: true, objectives: true, coverImage: true, centerIds: true, status: true, createdAt: true, updatedAt: true,
} as const;

export class PrismaProgramRepository implements ProgramRepository {
  constructor(private readonly db: DbClient) {}

  async list({ page, limit, status, family, ageMonths }: ProgramFilter): Promise<Page<Program>> {
    const where: Prisma.ProgramWhereInput = {
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(family ? { family } : {}),
      ...(ageMonths !== undefined ? { minAgeMonths: { lte: ageMonths }, maxAgeMonths: { gt: ageMonths } } : {}),
    };
    const [items, total] = await Promise.all([
      this.db.program.findMany({
        where, select, orderBy: [{ family: 'asc' }, { minAgeMonths: 'asc' }],
        skip: (page - 1) * limit, take: limit,
      }),
      this.db.program.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  findById(id: string): Promise<Program | null> {
    return this.db.program.findFirst({ where: { id, deletedAt: null }, select });
  }

  findByName(name: string): Promise<Program | null> {
    return this.db.program.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, deletedAt: null }, select });
  }

  create(input: ProgramInput, createdBy: string): Promise<Program> {
    return this.db.program.create({ data: { ...input, createdBy }, select });
  }

  update(id: string, input: Partial<ProgramInput>): Promise<Program> {
    return this.db.program.update({ where: { id }, data: input, select });
  }

  async softDelete(id: string, at: Date): Promise<void> {
    const current = await this.db.program.findUniqueOrThrow({ where: { id }, select: { name: true } });
    await this.db.program.update({
      where: { id },
      data: { deletedAt: at, status: 'INACTIVE', name: `${current.name} [deleted ${at.toISOString()}]` },
    });
  }
}
