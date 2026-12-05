import type { LegalDocumentType } from '@prisma/client';
import type { RoleName } from '../../core/permissions.js';
import type { DbClient } from '../../lib/prisma.js';

/** Which roles must accept each document type (BR-10, CUST-06). */
export const LEGAL_AUDIENCE: Record<LegalDocumentType, readonly RoleName[]> = {
  TERMS: ['ADMIN', 'SUPER_COACH', 'COACH', 'PARENT'],
  PRIVACY_NOTICE: ['ADMIN', 'SUPER_COACH', 'COACH', 'PARENT'],
  PARENT_DOS_DONTS: ['PARENT'],
  COACH_CODE: ['COACH', 'SUPER_COACH'],
};

export function typesFor(role: RoleName): LegalDocumentType[] {
  return (Object.keys(LEGAL_AUDIENCE) as LegalDocumentType[]).filter((t) => LEGAL_AUDIENCE[t].includes(role));
}

export interface LegalDocument {
  id: string;
  type: LegalDocumentType;
  version: string;
  contentMd: string;
  requiresAcceptance: boolean;
  publishedAt: Date | null;
  createdAt: Date;
}

export interface AcceptanceView {
  id: string;
  userName: string;
  userEmail: string | null;
  type: LegalDocumentType;
  version: string;
  acceptedAt: Date;
  ip: string | null;
}

export interface LegalRepository {
  publish(input: { type: LegalDocumentType; version: string; contentMd: string; requiresAcceptance: boolean }, at: Date): Promise<LegalDocument>;
  findById(id: string): Promise<LegalDocument | null>;
  findVersion(type: LegalDocumentType, version: string): Promise<LegalDocument | null>;
  list(): Promise<LegalDocument[]>;
  /** Latest published version of each given type. */
  latestOf(types: LegalDocumentType[]): Promise<LegalDocument[]>;
  listAcceptances(): Promise<AcceptanceView[]>;
  acceptedIds(userId: string, documentIds: string[]): Promise<Set<string>>;
  accept(input: { userId: string; legalDocumentId: string; ip?: string | undefined; userAgent?: string | undefined }, at: Date): Promise<void>;
}

const select = { id: true, type: true, version: true, contentMd: true, requiresAcceptance: true, publishedAt: true, createdAt: true } as const;

export class PrismaLegalRepository implements LegalRepository {
  constructor(private readonly db: DbClient) {}

  publish(input: { type: LegalDocumentType; version: string; contentMd: string; requiresAcceptance: boolean }, at: Date): Promise<LegalDocument> {
    return this.db.legalDocument.create({ data: { ...input, publishedAt: at }, select });
  }

  findById(id: string): Promise<LegalDocument | null> {
    return this.db.legalDocument.findFirst({ where: { id, publishedAt: { not: null } }, select });
  }

  findVersion(type: LegalDocumentType, version: string): Promise<LegalDocument | null> {
    return this.db.legalDocument.findUnique({ where: { type_version: { type, version } }, select });
  }

  list(): Promise<LegalDocument[]> {
    return this.db.legalDocument.findMany({ select, orderBy: [{ type: 'asc' }, { publishedAt: 'desc' }] });
  }

  async latestOf(types: LegalDocumentType[]): Promise<LegalDocument[]> {
    if (types.length === 0) return [];
    return this.db.legalDocument.findMany({
      where: { type: { in: types }, publishedAt: { not: null } },
      distinct: ['type'],
      orderBy: [{ type: 'asc' }, { publishedAt: 'desc' }],
      select,
    });
  }

  async listAcceptances(): Promise<AcceptanceView[]> {
    const rows = await this.db.documentAcceptance.findMany({
      orderBy: { acceptedAt: 'desc' },
      take: 500,
      select: { id: true, acceptedAt: true, ip: true, user: { select: { fullName: true, email: true } }, legalDocument: { select: { type: true, version: true } } },
    });
    return rows.map((r) => ({ id: r.id, userName: r.user.fullName, userEmail: r.user.email, type: r.legalDocument.type, version: r.legalDocument.version, acceptedAt: r.acceptedAt, ip: r.ip }));
  }

  async acceptedIds(userId: string, documentIds: string[]): Promise<Set<string>> {
    if (documentIds.length === 0) return new Set();
    const rows = await this.db.documentAcceptance.findMany({
      where: { userId, legalDocumentId: { in: documentIds } },
      select: { legalDocumentId: true },
    });
    return new Set(rows.map((r) => r.legalDocumentId));
  }

  async accept(input: { userId: string; legalDocumentId: string; ip?: string | undefined; userAgent?: string | undefined }, at: Date): Promise<void> {
    await this.db.documentAcceptance.upsert({
      where: { userId_legalDocumentId: { userId: input.userId, legalDocumentId: input.legalDocumentId } },
      update: {},
      create: {
        userId: input.userId,
        legalDocumentId: input.legalDocumentId,
        scrolledToEnd: true,
        acceptedAt: at,
        ip: input.ip ?? null,
        userAgent: input.userAgent?.slice(0, 500) ?? null,
      },
    });
  }
}
