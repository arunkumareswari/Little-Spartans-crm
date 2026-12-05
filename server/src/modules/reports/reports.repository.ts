import type { DbClient } from '../../lib/prisma.js';
import { dateToIso, isoToDate } from '../../lib/time-ist.js';

export const EXPORT_ENTITIES = ['students', 'parents', 'coaches', 'enquiries', 'demos', 'attendance'] as const;
export type ExportEntity = (typeof EXPORT_ENTITIES)[number];

export interface ExportFilter {
  from?: string | undefined;
  to?: string | undefined;
  programId?: string | undefined;
}

export type ExportRow = Record<string, string>;

export interface AnalyticsSummary {
  children: { total: number; enrolled: number };
  coaches: number;
  leads: { total: number; converted: number; bySource: Array<{ source: string; count: number }> };
  attendance: { present: number; absent: number };
  programs: Array<{ name: string; students: number }>;
  /** Join dates of children added since `since`, for the monthly chart. */
  joined: string[];
}

export interface ReportsRepository {
  /** `today` is the IST date the attendance figures are for. */
  summary(since: Date, today: string): Promise<AnalyticsSummary>;
  rows(entity: ExportEntity, filter: ExportFilter): Promise<ExportRow[]>;
}

const LIMIT = 20_000;
const day = (value: Date | null | undefined) => (value ? dateToIso(value) : '');
const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));
const fullName = (c: { firstName: string; lastName: string | null }) => [c.firstName, c.lastName].filter(Boolean).join(' ');

export class PrismaReportsRepository implements ReportsRepository {
  constructor(private readonly db: DbClient) {}

  async summary(since: Date, today: string): Promise<AnalyticsSummary> {
    const db = this.db;
    const session = { sessionDate: isoToDate(today) };
    const [total, enrolled, coaches, leadTotal, converted, sources, present, absent, programs, active, joined] = await Promise.all([
      db.child.count({ where: { status: 'ACTIVE' } }),
      db.child.count({ where: { status: 'ACTIVE', enrolments: { some: { status: 'ACTIVE' } } } }),
      db.coach.count({ where: { status: { not: 'LEFT' } } }),
      db.lead.count(),
      db.lead.count({ where: { stage: 'CONVERTED' } }),
      db.lead.groupBy({ by: ['source'], _count: { _all: true } }),
      db.attendance.count({ where: { status: 'PRESENT', approvalStatus: 'APPROVED', session } }),
      db.attendance.count({ where: { status: 'ABSENT', approvalStatus: 'APPROVED', session } }),
      db.program.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      db.enrolment.findMany({ where: { status: 'ACTIVE' }, select: { programId: true, childId: true }, distinct: ['programId', 'childId'] }),
      db.child.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
    ]);
    return {
      children: { total, enrolled },
      coaches,
      leads: { total: leadTotal, converted, bySource: sources.map((s) => ({ source: s.source, count: s._count._all })) },
      attendance: { present, absent },
      programs: programs.map((p) => ({ name: p.name, students: active.filter((e) => e.programId === p.id).length })),
      joined: joined.map((c) => c.createdAt.toISOString()),
    };
  }

  rows(entity: ExportEntity, filter: ExportFilter): Promise<ExportRow[]> {
    return this[entity](filter);
  }

  /** A date-time range covering whole days. */
  private stamp({ from, to }: ExportFilter) {
    if (!from && !to) return undefined;
    return { ...(from ? { gte: new Date(`${from}T00:00:00+05:30`) } : {}), ...(to ? { lte: new Date(`${to}T23:59:59+05:30`) } : {}) };
  }

  private date({ from, to }: ExportFilter) {
    if (!from && !to) return undefined;
    return { ...(from ? { gte: isoToDate(from) } : {}), ...(to ? { lte: isoToDate(to) } : {}) };
  }

  private async students(filter: ExportFilter): Promise<ExportRow[]> {
    const range = this.stamp(filter);
    const rows = await this.db.child.findMany({
      where: {
        status: 'ACTIVE',
        ...(range ? { createdAt: range } : {}),
        ...(filter.programId ? { enrolments: { some: { programId: filter.programId, status: 'ACTIVE' } } } : {}),
      },
      orderBy: { code: 'asc' },
      take: LIMIT,
      select: {
        code: true, firstName: true, lastName: true, dob: true, gender: true, createdAt: true,
        guardianships: { where: { isPrimary: true }, select: { parent: { select: { fullName: true, phoneE164: true } } } },
        enrolments: { where: { status: 'ACTIVE' }, orderBy: { startDate: 'desc' }, take: 1, select: { endDate: true, program: { select: { name: true } }, batch: { select: { name: true, center: { select: { name: true } } } } } },
      },
    });
    return rows.map((c) => ({
      ID: c.code, Name: fullName(c), DateOfBirth: day(c.dob), Gender: text(c.gender),
      Program: text(c.enrolments[0]?.program.name), Batch: text(c.enrolments[0]?.batch.name), Location: text(c.enrolments[0]?.batch.center.name),
      EnrolmentEnds: day(c.enrolments[0]?.endDate), ParentName: text(c.guardianships[0]?.parent.fullName), ParentPhone: text(c.guardianships[0]?.parent.phoneE164),
      Added: day(c.createdAt),
    }));
  }

  private async parents(filter: ExportFilter): Promise<ExportRow[]> {
    const range = this.stamp(filter);
    const rows = await this.db.parent.findMany({
      where: range ? { createdAt: range } : {},
      orderBy: { fullName: 'asc' },
      take: LIMIT,
      select: { fullName: true, email: true, phoneE164: true, relationship: true, createdAt: true, guardianships: { select: { child: { select: { firstName: true, lastName: true } } } } },
    });
    return rows.map((p) => ({
      Name: p.fullName, Relationship: text(p.relationship), Email: text(p.email), Phone: p.phoneE164,
      Children: p.guardianships.map((g) => fullName(g.child)).join(', '), Added: day(p.createdAt),
    }));
  }

  private async coaches(filter: ExportFilter): Promise<ExportRow[]> {
    const range = this.date(filter);
    const rows = await this.db.coach.findMany({
      where: range ? { joinedOn: range } : {},
      orderBy: { code: 'asc' },
      take: LIMIT,
      select: { code: true, specialization: true, experienceYears: true, status: true, joinedOn: true, user: { select: { fullName: true, email: true, phoneE164: true } } },
    });
    return rows.map((c) => ({
      ID: c.code, Name: c.user.fullName, Specialization: text(c.specialization), ExperienceYears: text(c.experienceYears),
      Email: text(c.user.email), Phone: text(c.user.phoneE164), Status: c.status, Joined: day(c.joinedOn),
    }));
  }

  private async enquiries(filter: ExportFilter): Promise<ExportRow[]> {
    const range = this.stamp(filter);
    const rows = await this.db.lead.findMany({
      where: { ...(range ? { createdAt: range } : {}), ...(filter.programId ? { programInterestId: filter.programId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: LIMIT,
      select: { code: true, source: true, parentName: true, phoneE164: true, email: true, childName: true, stage: true, createdAt: true, program: { select: { name: true } }, center: { select: { name: true } } },
    });
    return rows.map((l) => ({
      ID: l.code, Source: l.source, ParentName: l.parentName, Phone: l.phoneE164, Email: text(l.email), ChildName: text(l.childName),
      Program: text(l.program?.name), Location: text(l.center?.name), Stage: l.stage, EnquiryDate: day(l.createdAt),
    }));
  }

  private async demos(filter: ExportFilter): Promise<ExportRow[]> {
    const range = this.date(filter);
    const rows = await this.db.demoBooking.findMany({
      where: { ...(range ? { demoDate: range } : {}), ...(filter.programId ? { programId: filter.programId } : {}) },
      orderBy: { demoDate: 'desc' },
      take: LIMIT,
      select: { code: true, childName: true, demoDate: true, startTime: true, status: true, lead: { select: { code: true, parentName: true, phoneE164: true } }, center: { select: { name: true } }, program: { select: { name: true } }, coach: { select: { fullName: true } } },
    });
    return rows.map((d) => ({
      DemoID: d.code, EnquiryRef: d.lead.code, ChildName: d.childName, ParentName: d.lead.parentName, Phone: d.lead.phoneE164,
      Location: d.center.name, Program: d.program.name, DemoDate: day(d.demoDate), DemoTime: d.startTime, Coach: text(d.coach?.fullName), Status: d.status,
    }));
  }

  private async attendance(filter: ExportFilter): Promise<ExportRow[]> {
    const range = this.date(filter);
    const rows = await this.db.attendance.findMany({
      where: { session: { ...(range ? { sessionDate: range } : {}), ...(filter.programId ? { batch: { programId: filter.programId } } : {}) } },
      orderBy: { session: { sessionDate: 'desc' } },
      take: LIMIT,
      select: {
        status: true, approvalStatus: true, markedAt: true,
        child: { select: { code: true, firstName: true, lastName: true } },
        session: { select: { sessionDate: true, batch: { select: { name: true, center: { select: { name: true } }, program: { select: { name: true } } } } } },
      },
    });
    return rows.map((a) => ({
      Date: day(a.session.sessionDate), Location: a.session.batch.center.name, Program: a.session.batch.program.name, Batch: a.session.batch.name,
      ChildID: a.child.code, ChildName: fullName(a.child), Status: a.status, Approval: a.approvalStatus, RecordedAt: a.markedAt.toISOString(),
    }));
  }
}
