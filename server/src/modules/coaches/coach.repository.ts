import type { Prisma } from '@prisma/client';
import type { RoleName } from '../../core/permissions.js';
import type { DbClient } from '../../lib/prisma.js';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';
import type { Page } from '../../core/pagination.js';
import type { CoachEdit, CoachFilter, CoachRecord, CoachStatus, NewCoach, SensitiveBlobs } from './coach.types.js';

/** Persistence of coach profiles and their encrypted KYC (module 4). Services depend on this interface, not on Prisma. */
export interface CoachRepository {
  nextSequence(name: string): Promise<number>;
  create(input: NewCoach): Promise<CoachRecord>;
  findById(id: string): Promise<CoachRecord | null>;
  codeTaken(code: string): Promise<boolean>;
  findByUserId(userId: string): Promise<CoachRecord | null>;
  list(filter: CoachFilter): Promise<Page<CoachRecord>>;
  /** Optimistic edit (C-06): null when `version` no longer matches. */
  edit(id: string, version: number, changes: CoachEdit): Promise<CoachRecord | null>;
  /** Moves the coach to `status` (LEFT carries the date and reason). Null when `version` no longer matches. */
  setStatus(id: string, version: number, change: { status: CoachStatus; leftOn: string | null; leftReason: string | null }): Promise<CoachRecord | null>;
  /** Removes the coach and their login (roles, sessions, tokens and KYC go with them). Fails if any record points at them. */
  deletePermanently(id: string, userId: string): Promise<void>;
  photoKey(id: string): Promise<string | null>;
  setPhotoKey(id: string, key: string): Promise<void>;
  getSensitive(coachId: string): Promise<SensitiveBlobs | null>;
  /** Fields that are `undefined` stay as they are, `null` clears them. */
  saveSensitive(coachId: string, blobs: SensitiveBlobs, updatedBy: string): Promise<void>;
}

const COLUMN = {
  aadhaar: 'aadhaarEnc', pan: 'panEnc', bankAccount: 'bankAccountEnc', ifsc: 'ifscEnc', bankName: 'bankNameEnc', branch: 'branchEnc', accountHolder: 'accountHolderEnc',
} as const;

const coachInclude = {
  user: { select: { fullName: true, email: true, phoneE164: true, status: true, lastLoginAt: true, roles: { select: { role: true }, orderBy: { role: 'asc' } } } },
} as const satisfies Prisma.CoachInclude;

type CoachRow = Prisma.CoachGetPayload<{ include: typeof coachInclude }>;

function toCoach(row: CoachRow): CoachRecord {
  return {
    id: row.id, userId: row.userId, code: row.code,
    fullName: row.user.fullName, email: row.user.email, phoneE164: row.user.phoneE164, userStatus: row.user.status,
    roles: row.user.roles.map((r: { role: RoleName }) => r.role), lastLoginAt: row.user.lastLoginAt,
    dob: row.dob ? dateToIso(row.dob) : null, gender: row.gender, address: row.address, whatsappE164: row.whatsappE164,
    specialization: row.specialization, experienceYears: row.experienceYears, qualifications: row.qualifications, certification: row.certification, skills: row.skills,
    employmentType: row.employmentType, joinedOn: dateToIso(row.joinedOn), status: row.status,
    leftOn: row.leftOn ? dateToIso(row.leftOn) : null, leftReason: row.leftReason, version: row.version, createdAt: row.createdAt,
    photoRef: row.photoKey ? row.photoKey.slice(-16, -4) : null,
  };
}

export class PrismaCoachRepository implements CoachRepository {
  constructor(private readonly db: DbClient) {}

  async nextSequence(name: string): Promise<number> {
    const rows = await this.db.$queryRaw<{ value: number }[]>`
      INSERT INTO id_sequences (name, value) VALUES (${name}, 1)
      ON CONFLICT (name) DO UPDATE SET value = id_sequences.value + 1
      RETURNING value`;
    return rows[0]!.value;
  }

  async create(input: NewCoach): Promise<CoachRecord> {
    const row = await this.db.coach.create({
      data: {
        userId: input.userId, code: input.code, dob: input.dob ? isoToDate(input.dob) : null, gender: input.gender, address: input.address,
        whatsappE164: input.whatsappE164, specialization: input.specialization, experienceYears: input.experienceYears,
        qualifications: input.qualifications, certification: input.certification, skills: input.skills, employmentType: input.employmentType, joinedOn: isoToDate(input.joinedOn),
        createdBy: input.createdBy,
      },
      include: coachInclude,
    });
    return toCoach(row);
  }

  async codeTaken(code: string): Promise<boolean> {
    return (await this.db.coach.count({ where: { code: { equals: code, mode: 'insensitive' } } })) > 0;
  }

  async photoKey(id: string): Promise<string | null> {
    return (await this.db.coach.findUnique({ where: { id }, select: { photoKey: true } }))?.photoKey ?? null;
  }

  async setPhotoKey(id: string, key: string): Promise<void> {
    await this.db.coach.update({ where: { id }, data: { photoKey: key } });
  }

  async findById(id: string): Promise<CoachRecord | null> {
    const row = await this.db.coach.findUnique({ where: { id }, include: coachInclude });
    return row ? toCoach(row) : null;
  }

  async findByUserId(userId: string): Promise<CoachRecord | null> {
    const row = await this.db.coach.findUnique({ where: { userId }, include: coachInclude });
    return row ? toCoach(row) : null;
  }

  async list({ page, limit, search, status, role, onlyUserId }: CoachFilter): Promise<Page<CoachRecord>> {
    const term = search?.trim();
    const where: Prisma.CoachWhereInput = {
      ...(status ? { status } : {}),
      ...(onlyUserId ? { userId: onlyUserId } : {}),
      ...(role ? { user: { roles: { some: { role } } } } : {}),
      ...(term
        ? {
            OR: [
              { code: { contains: term, mode: 'insensitive' } },
              { specialization: { contains: term, mode: 'insensitive' } },
              { user: { fullName: { contains: term, mode: 'insensitive' } } },
              { user: { email: { contains: term, mode: 'insensitive' } } },
              { user: { phoneE164: { contains: term.replace(/[\s+-]/g, '') } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.coach.findMany({ where, include: coachInclude, orderBy: [{ status: 'asc' }, { user: { fullName: 'asc' } }], skip: (page - 1) * limit, take: limit }),
      this.db.coach.count({ where }),
    ]);
    return { items: rows.map(toCoach), total, page, limit };
  }

  async edit(id: string, version: number, changes: CoachEdit): Promise<CoachRecord | null> {
    const { dob, joinedOn, ...rest } = changes;
    const { count } = await this.db.coach.updateMany({
      where: { id, version },
      data: {
        ...rest,
        ...(dob !== undefined ? { dob: dob ? isoToDate(dob) : null } : {}),
        ...(joinedOn !== undefined ? { joinedOn: isoToDate(joinedOn) } : {}),
        version: { increment: 1 },
      },
    });
    return count === 0 ? null : this.findById(id);
  }

  async setStatus(id: string, version: number, change: { status: CoachStatus; leftOn: string | null; leftReason: string | null }): Promise<CoachRecord | null> {
    const { count } = await this.db.coach.updateMany({
      where: { id, version },
      data: { status: change.status, leftOn: change.leftOn ? isoToDate(change.leftOn) : null, leftReason: change.leftReason, version: { increment: 1 } },
    });
    return count === 0 ? null : this.findById(id);
  }

  async deletePermanently(id: string, userId: string): Promise<void> {
    await this.db.coach.delete({ where: { id } });
    await this.db.user.delete({ where: { id: userId } });
  }

  async getSensitive(coachId: string): Promise<SensitiveBlobs | null> {
    const row = await this.db.coachSensitive.findUnique({ where: { coachId } });
    if (!row) return null;
    return {
      aadhaar: row.aadhaarEnc, pan: row.panEnc, bankAccount: row.bankAccountEnc, ifsc: row.ifscEnc, bankName: row.bankNameEnc, branch: row.branchEnc, accountHolder: row.accountHolderEnc,
    };
  }

  async saveSensitive(coachId: string, blobs: SensitiveBlobs, updatedBy: string): Promise<void> {
    const data: Record<string, Uint8Array | null> = {};
    for (const [field, column] of Object.entries(COLUMN)) {
      const value = blobs[field as keyof typeof COLUMN];
      if (value !== undefined) data[column] = value;
    }
    await this.db.coachSensitive.upsert({
      where: { coachId },
      create: { coachId, updatedBy, ...data },
      update: { updatedBy, ...data },
    });
  }
}
