import { addDays, isoToDate } from '../src/lib/time-ist.js';
import type { Page } from '../src/core/pagination.js';
import type { ActiveBatchCounter, BatchFilter, BatchPatch, BatchRepository, NewBatch } from '../src/modules/scheduling/batch.repository.js';
import type { HolidayRepository } from '../src/modules/scheduling/holiday.repository.js';
import type { CancelDetails, SessionListFilter, SessionRepository } from '../src/modules/scheduling/session.repository.js';
import type { SessionDependencies } from '../src/modules/scheduling/session-dependencies.js';
import type {
  BatchRecord, BatchView, DomainEventType, HolidayRecord, NewHoliday, NewSession, SessionRecord, SessionView, SessionWithCentre,
} from '../src/modules/scheduling/scheduling.types.js';
import type { DomainEventRepository } from '../src/modules/events/domain-event.repository.js';
import { FakeClock, FakeUnitOfWork, InMemoryAudit } from './fakes.js';

/** In-memory scheduling repositories. They enforce the same unique key as the database. */

let seq = 0;
const id = (p: string) => `${p}-${++seq}`;

export class InMemoryBatches implements BatchRepository, ActiveBatchCounter {
  batches: BatchRecord[] = [];
  constructor(private readonly lookups: { centers: Map<string, string>; programs: Map<string, { name: string; minAgeMonths: number; maxAgeMonths: number }> }) {}

  private view(b: BatchRecord, today: string, sessions: InMemorySessions): BatchView {
    const program = this.lookups.programs.get(b.programId)!;
    return {
      ...b,
      center: { id: b.centerId, name: this.lookups.centers.get(b.centerId)! },
      program: { id: b.programId, ...program },
      defaultCoach: b.defaultCoachId ? { id: b.defaultCoachId, name: 'Coach' } : null,
      defaultCoach2: b.defaultCoach2Id ? { id: b.defaultCoach2Id, name: 'Coach' } : null,
      upcomingSessions: sessions.sessions.filter((s) => s.batchId === b.id && s.status === 'SCHEDULED' && s.sessionDate >= today).length,
      enrolled: 0,
      waitlisted: 0,
    };
  }
  sessionsRef!: InMemorySessions;

  async list(f: BatchFilter): Promise<Page<BatchView>> {
    const items = this.batches
      .filter((b) => (!f.centerId || b.centerId === f.centerId) && (!f.programId || b.programId === f.programId) && (f.status ? b.status === f.status : b.status !== 'CLOSED'))
      .map((b) => this.view(b, f.today, this.sessionsRef));
    return { items, total: items.length, page: f.page, limit: f.limit };
  }
  async roster() {
    return [];
  }
  async waitlist() {
    return [];
  }
  async kidExists() {
    return true;
  }
  async addToWaitlist() {}
  async removeFromWaitlist() {
    return false;
  }
  async findById(batchId: string) {
    return this.batches.find((b) => b.id === batchId) ?? null;
  }
  async findViewById(batchId: string, today: string) {
    const b = this.batches.find((x) => x.id === batchId);
    return b ? this.view(b, today, this.sessionsRef) : null;
  }
  async nameTaken(centerId: string, name: string, excludeId?: string) {
    return this.batches.some((b) => b.centerId === centerId && b.status !== 'CLOSED' && b.name.toLowerCase() === name.toLowerCase() && b.id !== excludeId);
  }
  async create(input: NewBatch, _createdBy?: string) {
    const record: BatchRecord = { id: id('batch'), ...input, description: input.description ?? null, ageLabel: input.ageLabel ?? null, level: input.level ?? null, defaultCoachId: input.defaultCoachId ?? null, defaultCoach2Id: input.defaultCoach2Id ?? null, coachesSetBy: input.coachesSetBy ?? null, kidsPerCoach: input.kidsPerCoach ?? null, sessionsPerTerm: input.sessionsPerTerm ?? null, status: 'ACTIVE', generatedThrough: null, closedAt: null, createdAt: new Date() };
    this.batches.push(record);
    return record;
  }
  async update(batchId: string, patch: BatchPatch) {
    const b = this.batches.find((x) => x.id === batchId)!;
    Object.assign(b, patch);
    return b;
  }
  async setGeneratedThrough(batchId: string, date: string | null) {
    this.batches.find((x) => x.id === batchId)!.generatedThrough = date;
  }
  async close(batchId: string, at: Date) {
    const b = this.batches.find((x) => x.id === batchId)!;
    Object.assign(b, { status: 'CLOSED', closedAt: at });
    return b;
  }
  async listActive() {
    return this.batches.filter((b) => b.status === 'ACTIVE');
  }
  async countActiveForCenter(centerId: string) {
    return this.batches.filter((b) => b.centerId === centerId && b.status !== 'CLOSED').length;
  }
  async countActiveForProgram(programId: string) {
    return this.batches.filter((b) => b.programId === programId && b.status !== 'CLOSED').length;
  }
}

export class InMemorySessions implements SessionRepository {
  sessions: SessionRecord[] = [];
  constructor(private readonly batches: InMemoryBatches, private readonly holidays: InMemoryHolidays) {}

  private centreOf(batchId: string) {
    return this.batches.batches.find((b) => b.id === batchId)!.centerId;
  }
  private withCentre(s: SessionRecord): SessionWithCentre {
    return { ...s, centerId: this.centreOf(s.batchId) };
  }
  private build(row: NewSession): SessionRecord {
    return { ...row, id: id('session'), rescheduledToSessionId: null, cancelReason: null, compCreditGranted: false, cancelledAt: null };
  }

  async createMany(rows: NewSession[]) {
    let created = 0;
    for (const row of rows) {
      if (row.occurrenceDate && this.sessions.some((s) => s.batchId === row.batchId && s.occurrenceDate === row.occurrenceDate)) continue; // unique key
      this.sessions.push(this.build(row));
      created++;
    }
    return created;
  }
  async create(row: NewSession) {
    const record = this.build(row);
    this.sessions.push(record);
    return record;
  }
  async findById(sessionId: string) {
    const s = this.sessions.find((x) => x.id === sessionId);
    return s ? this.withCentre(s) : null;
  }
  private toView(s: SessionRecord): SessionView {
    const batch = this.batches.batches.find((b) => b.id === s.batchId)!;
    const holiday = s.holidayId ? this.holidays.holidays.find((h) => h.id === s.holidayId) : undefined;
    return {
      ...s,
      batch: { id: batch.id, name: batch.name },
      center: { id: batch.centerId, name: this.batches['lookups'].centers.get(batch.centerId)! },
      program: { id: batch.programId, name: this.batches['lookups'].programs.get(batch.programId)!.name },
      holiday: holiday ? { id: holiday.id, reason: holiday.reason, note: holiday.note } : null,
    };
  }
  async findViewById(sessionId: string) {
    const s = this.sessions.find((x) => x.id === sessionId);
    if (!s) return null;
    return { ...this.toView(s), rescheduledToId: s.rescheduledToSessionId, rescheduledFromId: this.sessions.find((x) => x.rescheduledToSessionId === s.id)?.id ?? null };
  }
  async list(f: SessionListFilter) {
    return this.sessions
      .filter((s) => s.sessionDate >= f.from && s.sessionDate <= f.to && (!f.status || s.status === f.status) && (!f.batchId || s.batchId === f.batchId) && (!f.centerId || this.centreOf(s.batchId) === f.centerId))
      .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
      .map((s) => this.toView(s));
  }
  async futureRegularOpen(batchId: string, afterDate: string) {
    return this.sessions.filter((s) => s.batchId === batchId && s.origin === 'REGULAR' && ['SCHEDULED', 'HOLIDAY'].includes(s.status) && s.sessionDate > afterDate);
  }
  async updateTimes(sessionId: string, startAt: Date, endAt: Date) {
    Object.assign(this.sessions.find((s) => s.id === sessionId)!, { startAt, endAt });
  }
  async deleteMany(ids: string[]) {
    this.sessions = this.sessions.filter((s) => !ids.includes(s.id));
  }
  async cancel(sessionId: string, d: CancelDetails) {
    const s = this.sessions.find((x) => x.id === sessionId)!;
    Object.assign(s, { status: 'CANCELLED', cancelReason: d.reason, cancelledAt: d.at, compCreditGranted: d.compCreditGranted });
    return s;
  }
  async cancelMany(ids: string[], d: CancelDetails) {
    for (const sid of ids) await this.cancel(sid, d);
  }
  async markRescheduled(sessionId: string, toSessionId: string) {
    Object.assign(this.sessions.find((s) => s.id === sessionId)!, { status: 'RESCHEDULED', rescheduledToSessionId: toSessionId });
  }
  async scheduledInRange(range: { from: string; to: string }, scope: { centerId?: string | null; batchId?: string | null }) {
    return this.sessions
      .filter((s) => s.status === 'SCHEDULED' && s.sessionDate >= range.from && s.sessionDate <= range.to && (!scope.batchId || s.batchId === scope.batchId) && (!scope.centerId || this.centreOf(s.batchId) === scope.centerId))
      .filter((s) => this.batches.batches.find((b) => b.id === s.batchId)!.status !== 'CLOSED')
      .map((s) => this.withCentre(s));
  }
  async withHoliday(holidayId: string, fromDate: string) {
    return this.sessions.filter((s) => s.holidayId === holidayId && s.status === 'HOLIDAY' && s.sessionDate >= fromDate).map((s) => this.withCentre(s));
  }
  async setHoliday(ids: string[], holidayId: string) {
    for (const s of this.sessions) if (ids.includes(s.id)) Object.assign(s, { status: 'HOLIDAY', holidayId });
  }
  async clearHoliday(ids: string[]) {
    for (const s of this.sessions) if (ids.includes(s.id)) Object.assign(s, { status: 'SCHEDULED', holidayId: null });
  }
  async tagHoliday(ids: string[], holidayId: string) {
    for (const s of this.sessions) if (ids.includes(s.id)) Object.assign(s, { holidayId });
  }
  async movedByHoliday(holidayId: string) {
    return this.sessions.filter((s) => s.holidayId === holidayId && s.status === 'RESCHEDULED').map((s) => this.withCentre(s));
  }
  async restoreMoved(id: string) {
    Object.assign(this.sessions.find((s) => s.id === id)!, { status: 'SCHEDULED', rescheduledToSessionId: null, holidayId: null });
  }
  async overlapsInBatch(batchId: string, startAt: Date, endAt: Date, excludeId?: string) {
    return this.sessions.some((s) => s.batchId === batchId && s.status === 'SCHEDULED' && s.id !== excludeId && s.startAt < endAt && s.endAt > startAt);
  }
}

export class InMemoryHolidays implements HolidayRepository {
  holidays: (HolidayRecord & { deleted: boolean })[] = [];
  constructor(private readonly names: { centers: Map<string, string>; batches: () => BatchRecord[] }) {}
  async create(input: NewHoliday, _createdBy?: string) {
    const record = {
      id: id('holiday'), ...input, createdAt: new Date(2026 + 0, 10, 1, 0, 0, seq), deleted: false,
      center: input.centerId ? { id: input.centerId, name: this.names.centers.get(input.centerId)! } : null,
      batch: input.batchId ? { id: input.batchId, name: this.names.batches().find((b) => b.id === input.batchId)!.name } : null,
    };
    this.holidays.push(record);
    return record;
  }
  async findById(holidayId: string) {
    return this.holidays.find((h) => h.id === holidayId && !h.deleted) ?? null;
  }
  async overlapping(range: { from: string; to: string }) {
    return this.holidays.filter((h) => !h.deleted && h.dateFrom <= range.to && h.dateTo >= range.from);
  }
  async softDelete(holidayId: string) {
    this.holidays.find((h) => h.id === holidayId)!.deleted = true;
  }
}

export class InMemoryEvents implements DomainEventRepository {
  events: { type: DomainEventType; payload: Record<string, unknown> }[] = [];
  async append(type: DomainEventType, payload: Record<string, unknown>) {
    this.events.push({ type, payload });
  }
  ofType(type: DomainEventType) {
    return this.events.filter((e) => e.type === type);
  }
}

export class FakeDependencies implements SessionDependencies {
  withData = new Set<string>();
  async hasDependents(ids: string[]) {
    return new Set(ids.filter((i) => this.withData.has(i)));
  }
}

export const KK_NAGAR = 'center-kk';
export const KILPAUK = 'center-kilpauk';
export const MOVERS = 'program-movers';
export const GRASPERS = 'program-graspers';

/** A complete in-memory scheduling world. "Now" is Tue 1 Dec 2026, 10:00 IST (plan §10). */
export function schedulingWorld() {
  const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
  const centers = new Map([[KK_NAGAR, 'KK Nagar'], [KILPAUK, 'Kilpauk']]);
  const programs = new Map([
    [MOVERS, { name: 'Multi-Sports Movers', minAgeMonths: 30, maxAgeMonths: 42 }],
    [GRASPERS, { name: 'Multi-Sports Graspers', minAgeMonths: 18, maxAgeMonths: 30 }],
  ]);
  const batches = new InMemoryBatches({ centers, programs });
  const holidays = new InMemoryHolidays({ centers, batches: () => batches.batches });
  const classSessions = new InMemorySessions(batches, holidays);
  batches.sessionsRef = classSessions;
  const events = new InMemoryEvents();
  const audit = new InMemoryAudit();
  const dependencies = new FakeDependencies();
  const centreLookup = { findById: async (cid: string) => (centers.has(cid) ? ({ id: cid, name: centers.get(cid)!, status: 'ACTIVE' } as never) : null) };
  const programLookup = { findById: async (pid: string) => (programs.has(pid) ? ({ id: pid, name: programs.get(pid)!.name, status: 'ACTIVE' } as never) : null) };
  const repos = { batches, classSessions, holidays, events, audit, centers: centreLookup, programs: programLookup };
  const uow = new FakeUnitOfWork(repos);
  const admin = { userId: 'admin-1', role: 'ADMIN' as const };
  return { clock, batches, classSessions, holidays, events, audit, dependencies, repos, uow, admin, centers, programs, addDays, isoToDate };
}

export type SchedulingWorld = ReturnType<typeof schedulingWorld>;
