import { Prisma, type CenterProgramType, type RecordStatus, type VenueType } from '@prisma/client';
import type { Page, PaginationQuery } from '../../core/pagination.js';
import type { DbClient } from '../../lib/prisma.js';

export interface Center {
  id: string;
  name: string;
  address: string;
  code: string | null;
  state: string | null;
  pinCode: string | null;
  operatingDays: string | null;
  operatingHours: string | null;
  capacity: number | null;
  programTypes: CenterProgramType[];
  city: string | null;
  courts: string[];
  geoLat: number | null;
  geoLng: number | null;
  venueType: VenueType;
  spaceDetails: string | null;
  venueManagerName: string | null;
  venueManagerPhone: string | null;
  status: RecordStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface CenterInput {
  name: string;
  address: string;
  code?: string | null | undefined;
  state?: string | null | undefined;
  pinCode?: string | null | undefined;
  operatingDays?: string | null | undefined;
  operatingHours?: string | null | undefined;
  capacity?: number | null | undefined;
  programTypes?: CenterProgramType[] | undefined;
  city?: string | null | undefined;
  courts?: string[] | undefined;
  geoLat?: number | null | undefined;
  geoLng?: number | null | undefined;
  venueType?: VenueType | undefined;
  spaceDetails?: string | null | undefined;
  venueManagerName?: string | null | undefined;
  venueManagerPhone?: string | null | undefined;
  status?: RecordStatus | undefined;
}

export interface CenterFilter extends PaginationQuery {
  status?: RecordStatus | undefined;
  search?: string | undefined;
}

export interface CenterRepository {
  list(filter: CenterFilter): Promise<Page<Center>>;
  findById(id: string): Promise<Center | null>;
  findByName(name: string): Promise<Center | null>;
  create(input: CenterInput, createdBy: string): Promise<Center>;
  update(id: string, input: Partial<CenterInput>): Promise<Center>;
  softDelete(id: string, at: Date): Promise<void>;
}

type CenterRow = Omit<Center, 'geoLat' | 'geoLng'> & {
  geoLat: Prisma.Decimal | null;
  geoLng: Prisma.Decimal | null;
};

const select = {
  id: true, name: true, address: true, code: true, state: true, pinCode: true, operatingDays: true, operatingHours: true, capacity: true, programTypes: true, city: true, courts: true, geoLat: true, geoLng: true, venueType: true,
  spaceDetails: true, venueManagerName: true, venueManagerPhone: true, status: true,
  createdAt: true, updatedAt: true,
} as const;

function toCenter(row: CenterRow): Center {
  return { ...row, geoLat: row.geoLat?.toNumber() ?? null, geoLng: row.geoLng?.toNumber() ?? null };
}

export class PrismaCenterRepository implements CenterRepository {
  constructor(private readonly db: DbClient) {}

  async list({ page, limit, status, search }: CenterFilter): Promise<Page<Center>> {
    const where: Prisma.CenterWhereInput = {
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.center.findMany({ where, select, orderBy: { name: 'asc' }, skip: (page - 1) * limit, take: limit }),
      this.db.center.count({ where }),
    ]);
    return { items: rows.map(toCenter), total, page, limit };
  }

  async findById(id: string): Promise<Center | null> {
    const row = await this.db.center.findFirst({ where: { id, deletedAt: null }, select });
    return row ? toCenter(row) : null;
  }

  async findByName(name: string): Promise<Center | null> {
    const row = await this.db.center.findFirst({
      where: { name: { equals: name, mode: 'insensitive' }, deletedAt: null },
      select,
    });
    return row ? toCenter(row) : null;
  }

  async create(input: CenterInput, createdBy: string): Promise<Center> {
    return toCenter(await this.db.center.create({ data: { ...input, createdBy }, select }));
  }

  async update(id: string, input: Partial<CenterInput>): Promise<Center> {
    return toCenter(await this.db.center.update({ where: { id }, data: input, select }));
  }

  async softDelete(id: string, at: Date): Promise<void> {
    // Rename on delete so the unique name can be reused by a new centre.
    const current = await this.db.center.findUniqueOrThrow({ where: { id }, select: { name: true } });
    await this.db.center.update({
      where: { id },
      data: { deletedAt: at, status: 'INACTIVE', name: `${current.name} [deleted ${at.toISOString()}]` },
    });
  }
}
