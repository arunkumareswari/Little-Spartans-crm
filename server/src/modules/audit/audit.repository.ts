import { Prisma } from '@prisma/client';
import type { ActorContext } from '../../core/context.js';
import type { RoleName } from '../../core/permissions.js';
import type { DbClient } from '../../lib/prisma.js';

export interface AuditEntry {
  actorUserId: string | null;
  actorRole: RoleName | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  ip?: string | null;
  requestId?: string | null;
}

export interface AuditRepository {
  append(entry: AuditEntry): Promise<void>;
}

/** Builds an audit entry from the acting user's context. */
export function auditFrom(
  actor: ActorContext,
  entry: Omit<AuditEntry, 'actorUserId' | 'actorRole' | 'ip' | 'requestId'>,
): AuditEntry {
  return {
    ...entry,
    actorUserId: actor.userId,
    actorRole: actor.role,
    ip: actor.ip ?? null,
    requestId: actor.requestId ?? null,
  };
}

function toJson(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (value === undefined || value === null) return Prisma.DbNull;
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/** One audit entry as an admin screen shows it. */
export interface AuditItem {
  id: string;
  action: string;
  actorName: string | null;
  actorRole: RoleName | null;
  reason: string | null;
  /** The "after" snapshot (field names for edits, never secret values). */
  details: unknown;
  createdAt: Date;
}

/** Read side of the audit log (the log itself is append-only). */
export interface AuditReadRepository {
  listForEntity(entityType: string, entityId: string, limit: number): Promise<AuditItem[]>;
  /** The newest changes across the academy: what was done and by whom, without the changed values. */
  listRecent(limit: number): Promise<Array<{ id: string; action: string; actorName: string | null; createdAt: Date }>>;
  /** The audit trail, newest first: who did what and why, without the changed values. */
  listTrail(filter: { includeSignIns: boolean; limit: number }): Promise<TrailItem[]>;
}

export interface TrailItem {
  id: string;
  action: string;
  entityType: string;
  actorName: string | null;
  actorRole: RoleName | null;
  /** The name of the location, holiday, batch… changed. Never a person: those entries show only what was done. */
  subject: string | null;
  reason: string | null;
  ip: string | null;
  createdAt: Date;
}

const NAMED = ['center', 'holiday', 'batch', 'program', 'membership_plan', 'offer'];
function subjectOf(entityType: string, ...snapshots: Prisma.JsonValue[]): string | null {
  if (!NAMED.includes(entityType)) return null;
  const field = entityType === 'holiday' ? 'note' : 'name';
  for (const snapshot of snapshots) {
    if (snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) && typeof snapshot[field] === 'string' && snapshot[field]) return snapshot[field];
  }
  return null;
}

export class PrismaAuditReadRepository implements AuditReadRepository {
  constructor(private readonly db: DbClient) {}

  async listTrail({ includeSignIns, limit }: { includeSignIns: boolean; limit: number }): Promise<TrailItem[]> {
    const rows = await this.db.auditLog.findMany({
      where: includeSignIns ? {} : { NOT: { action: { startsWith: 'auth.' } } },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { id: true, action: true, entityType: true, actorUserId: true, actorRole: true, before: true, after: true, reason: true, ip: true, createdAt: true },
    });
    const users = await this.db.user.findMany({ where: { id: { in: rows.map((r) => r.actorUserId).filter((id): id is string => id !== null) } }, select: { id: true, fullName: true } });
    const names = new Map(users.map((u) => [u.id, u.fullName]));
    return rows.map(({ actorUserId, before, after, ...r }) => ({ ...r, subject: subjectOf(r.entityType, after, before), actorName: actorUserId ? names.get(actorUserId) ?? null : null }));
  }

  async listRecent(limit: number) {
    const rows = await this.db.auditLog.findMany({ where: { NOT: { action: { startsWith: 'auth.' } } }, orderBy: { createdAt: 'desc' }, take: limit, select: { id: true, action: true, actorUserId: true, createdAt: true } });
    const users = await this.db.user.findMany({ where: { id: { in: rows.map((r) => r.actorUserId).filter((id): id is string => id !== null) } }, select: { id: true, fullName: true } });
    const names = new Map(users.map((u) => [u.id, u.fullName]));
    return rows.map((r) => ({ id: r.id, action: r.action, actorName: r.actorUserId ? names.get(r.actorUserId) ?? null : null, createdAt: r.createdAt }));
  }

  async listForEntity(entityType: string, entityId: string, limit: number): Promise<AuditItem[]> {
    const rows = await this.db.auditLog.findMany({ where: { entityType, entityId }, orderBy: { createdAt: 'desc' }, take: limit });
    const ids = [...new Set(rows.map((r) => r.actorUserId).filter((id): id is string => id !== null))];
    const users = ids.length ? await this.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } }) : [];
    const names = new Map(users.map((u) => [u.id, u.fullName]));
    return rows.map((r) => ({
      id: r.id, action: r.action, actorName: r.actorUserId ? names.get(r.actorUserId) ?? null : null, actorRole: r.actorRole,
      reason: r.reason, details: r.after, createdAt: r.createdAt,
    }));
  }
}

export class PrismaAuditRepository implements AuditRepository {
  constructor(private readonly db: DbClient) {}

  async append(entry: AuditEntry): Promise<void> {
    await this.db.auditLog.create({
      data: {
        actorUserId: entry.actorUserId,
        actorRole: entry.actorRole,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        before: toJson(entry.before),
        after: toJson(entry.after),
        reason: entry.reason ?? null,
        ip: entry.ip ?? null,
        requestId: entry.requestId ?? null,
      },
    });
  }
}
