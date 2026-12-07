import type { DbClient } from '../../lib/prisma.js';
import { dateToIso } from '../../lib/time-ist.js';

export interface FamilyChild {
  id: string;
  code: string;
  name: string;
  dob: string;
  enrolments: Array<{ batchId: string; batchName: string; programName: string; centerName: string; startDate: string }>;
}

/** What a parent may see: the children they are guardian of. */
export interface FamilyRepository {
  isGuardian(userId: string, childId: string): Promise<boolean>;
  childrenOf(userId: string): Promise<FamilyChild[]>;
}

export class PrismaFamilyRepository implements FamilyRepository {
  constructor(private readonly db: DbClient) {}

  async isGuardian(userId: string, childId: string): Promise<boolean> {
    return (await this.db.guardianship.count({ where: { childId, parent: { userId } } })) > 0;
  }

  async childrenOf(userId: string): Promise<FamilyChild[]> {
    const rows = await this.db.guardianship.findMany({
      where: { parent: { userId } },
      orderBy: { createdAt: 'asc' },
      select: {
        child: {
          select: {
            id: true, code: true, firstName: true, lastName: true, dob: true,
            enrolments: {
              where: { status: 'ACTIVE' },
              orderBy: { startDate: 'asc' },
              select: { batchId: true, startDate: true, batch: { select: { name: true, program: { select: { name: true } }, center: { select: { name: true } } } } },
            },
          },
        },
      },
    });
    return rows.map(({ child: c }) => ({
      id: c.id, code: c.code, name: [c.firstName, c.lastName].filter(Boolean).join(' '), dob: dateToIso(c.dob),
      enrolments: c.enrolments.map((e) => ({ batchId: e.batchId, batchName: e.batch.name, programName: e.batch.program.name, centerName: e.batch.center.name, startDate: dateToIso(e.startDate) })),
    }));
  }
}
