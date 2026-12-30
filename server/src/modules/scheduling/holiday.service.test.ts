import { beforeEach, describe, expect, it } from 'vitest';
import { KILPAUK, KK_NAGAR, MOVERS, schedulingWorld, type SchedulingWorld } from '../../../test/scheduling-fakes.js';
import { NotFoundError, ValidationError } from '../../core/errors.js';
import { BatchService } from './batch.service.js';
import { HolidayService, type DeclareHolidayInput } from './holiday.service.js';
import { SessionGenerator } from './session-generator.js';
import { SessionService } from './session.service.js';

const CONFIRM = { confirm: true as const, reason: 'Declared in error' };
const declare = (over: Partial<DeclareHolidayInput> = {}): DeclareHolidayInput => ({
  scope: 'GLOBAL', dateFrom: '2026-12-23', dateTo: '2026-12-24', reason: 'PUBLIC', note: 'Christmas', ...over,
});

describe('HolidayService', () => {
  let w: SchedulingWorld;
  let holidays: HolidayService;
  let kkBatchId: string;
  let kilpaukBatchId: string;

  beforeEach(async () => {
    w = schedulingWorld();
    const batches = new BatchService({ uow: w.uow, generator: new SessionGenerator(w.clock), dependencies: w.dependencies, clock: w.clock });
    const base = { programId: MOVERS, startTime: '16:00', endTime: '17:00', capacity: 12, validFrom: '2026-12-01', validTo: null };
    kkBatchId = (await batches.create(w.admin, { ...base, centerId: KK_NAGAR, daysOfWeek: [2, 4] })).batch.id;
    kilpaukBatchId = (await batches.create(w.admin, { ...base, centerId: KILPAUK, daysOfWeek: [4] })).batch.id;
    holidays = new HolidayService({ uow: w.uow, clock: w.clock });
  });

  const session = (date: string, batchId = kkBatchId) => w.classSessions.sessions.find((s) => s.sessionDate === date && s.batchId === batchId)!;

  describe('S-41 validation', () => {
    it('no holidays in the past; today is allowed', async () => {
      await expect(holidays.declare(w.admin, declare({ dateFrom: '2026-11-30', dateTo: '2026-12-02' }))).rejects.toMatchObject({ details: [{ path: 'dateFrom' }] });
      await expect(holidays.declare(w.admin, declare({ dateFrom: '2026-12-01', dateTo: '2026-12-01' }))).resolves.toBeDefined();
    });

    it('dateTo cannot be before dateFrom, and the range is at most 92 days', async () => {
      await expect(holidays.declare(w.admin, declare({ dateFrom: '2026-12-10', dateTo: '2026-12-09' }))).rejects.toMatchObject({ details: [{ path: 'dateTo' }] });
      await expect(holidays.declare(w.admin, declare({ dateFrom: '2026-12-10', dateTo: '2027-03-12' }))).rejects.toMatchObject({ details: [{ path: 'dateTo' }] }); // 93 days inclusive
      await expect(holidays.declare(w.admin, declare({ dateFrom: '2026-12-10', dateTo: '2027-03-11' }))).resolves.toBeDefined(); // exactly 92 days inclusive
    });

    it('notes are at most 200 characters', async () => {
      await expect(holidays.declare(w.admin, declare({ note: 'x'.repeat(201) }))).rejects.toMatchObject({ details: [{ path: 'note' }] });
    });

    it('the target must match the scope', async () => {
      await expect(holidays.declare(w.admin, declare({ scope: 'CENTER' }))).rejects.toMatchObject({ details: [{ path: 'centerId' }] });
      await expect(holidays.declare(w.admin, declare({ scope: 'CENTER', centerId: 'nope' }))).rejects.toMatchObject({ details: [{ path: 'centerId' }] });
      await expect(holidays.declare(w.admin, declare({ scope: 'BATCH' }))).rejects.toMatchObject({ details: [{ path: 'batchId' }] });
      await expect(holidays.declare(w.admin, declare({ scope: 'GLOBAL', centerId: KK_NAGAR }))).rejects.toBeInstanceOf(ValidationError);
      await expect(holidays.declare(w.admin, declare({ scope: 'BATCH', batchId: kkBatchId, centerId: KK_NAGAR }))).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe('declare (S-42, S-43, S-45, S-46)', () => {
    it('A3 + S-43: a dry run counts the affected sessions per centre and writes nothing', async () => {
      const auditBefore = w.audit.entries.length; // the two batches created in beforeEach
      const eventsBefore = w.events.events.length;
      const result = await holidays.declare(w.admin, declare({ dryRun: true }));
      expect(result).toEqual({ dryRun: true, affectedSessions: 2, byCenter: [{ centerId: KILPAUK, centerName: 'Kilpauk', count: 1 }, { centerId: KK_NAGAR, centerName: 'KK Nagar', count: 1 }] }); // sorted by centre name
      expect(w.holidays.holidays).toHaveLength(0);
      expect(w.events.events).toHaveLength(eventsBefore);
      expect(w.audit.entries).toHaveLength(auditBefore);
      expect(session('2026-12-24').status).toBe('SCHEDULED');
    });

    it('S-42 + S-45: marks covered SCHEDULED sessions as HOLIDAY, writes the event and audit in one go', async () => {
      const result = await holidays.declare(w.admin, declare());
      if (result.dryRun) throw new Error('expected a real declaration');
      expect(result.affectedSessions).toBe(2);
      expect(session('2026-12-24')).toMatchObject({ status: 'HOLIDAY', holidayId: result.holiday.id });
      expect(session('2026-12-24', kilpaukBatchId)).toMatchObject({ status: 'HOLIDAY', holidayId: result.holiday.id });
      expect(session('2026-12-22').status).toBe('SCHEDULED'); // outside the range
      const [event] = w.events.ofType('HOLIDAY_DECLARED');
      expect(event!.payload).toMatchObject({ holidayId: result.holiday.id });
      expect((event!.payload.sessionIds as string[]).sort()).toEqual([session('2026-12-24').id, session('2026-12-24', kilpaukBatchId).id].sort());
      expect(w.audit.entries.at(-1)).toMatchObject({ action: 'holiday.declare', entityType: 'holiday' });
    });

    it('S-42: sessions in other statuses are untouched; moved sessions are covered too (A7)', async () => {
      await w.classSessions.cancel(session('2026-12-24').id, { reason: 'Rain', at: new Date(), by: 'a', compCreditGranted: true });
      const moved = await w.classSessions.create({ batchId: kkBatchId, origin: 'RESCHEDULE', occurrenceDate: null, sessionDate: '2026-12-12', startAt: new Date('2026-12-12T04:30:00Z'), endAt: new Date('2026-12-12T05:30:00Z'), status: 'SCHEDULED', holidayId: null });
      await holidays.declare(w.admin, declare({ dateFrom: '2026-12-12', dateTo: '2026-12-24' }));
      expect(session('2026-12-24').status).toBe('CANCELLED');
      expect(w.classSessions.sessions.find((s) => s.id === moved.id)!.status).toBe('HOLIDAY');
    });

    it('scope CENTER only affects that centre; scope BATCH only that batch', async () => {
      await holidays.declare(w.admin, declare({ scope: 'CENTER', centerId: KILPAUK }));
      expect(session('2026-12-24', kilpaukBatchId).status).toBe('HOLIDAY');
      expect(session('2026-12-24').status).toBe('SCHEDULED');
      await holidays.declare(w.admin, declare({ scope: 'BATCH', batchId: kkBatchId, dateFrom: '2026-12-22', dateTo: '2026-12-22' }));
      expect(session('2026-12-22').status).toBe('HOLIDAY');
      expect(session('2026-12-22', kilpaukBatchId)).toBeUndefined(); // Kilpauk runs Thursdays only
    });

    it('S-46: holidays never grant compensation credits', async () => {
      await holidays.declare(w.admin, declare());
      expect(w.classSessions.sessions.every((s) => s.compCreditGranted === false)).toBe(true);
    });

    it('sessions generated later pick the holiday up (S-23), so declaring ahead of the horizon works', async () => {
      await holidays.declare(w.admin, declare({ dateFrom: '2027-02-02', dateTo: '2027-02-02' }));
      expect(w.classSessions.sessions.some((s) => s.sessionDate === '2027-02-02')).toBe(false); // beyond the 56-day horizon: nothing to mark yet
      expect(w.holidays.holidays).toHaveLength(1);
    });
  });

  describe('remove (S-44, S-45)', () => {
    it('A8: sessions go back to SCHEDULED, an event and an audit row record the reason', async () => {
      const declared = await holidays.declare(w.admin, declare());
      if (declared.dryRun) throw new Error();
      await holidays.remove(w.admin, declared.holiday.id, CONFIRM);
      expect(session('2026-12-24')).toMatchObject({ status: 'SCHEDULED', holidayId: null });
      expect(w.events.ofType('HOLIDAY_REMOVED')).toHaveLength(1);
      expect(w.audit.entries.at(-1)).toMatchObject({ action: 'holiday.remove', reason: 'Declared in error' });
      expect(await holidays.list({ from: '2026-12-01', to: '2026-12-31' })).toEqual([]);
    });

    it('S-44: when another holiday still covers a session it stays HOLIDAY, pointing at the other one', async () => {
      const first = await holidays.declare(w.admin, declare());
      const second = await holidays.declare(w.admin, declare({ scope: 'CENTER', centerId: KK_NAGAR, dateFrom: '2026-12-24', dateTo: '2026-12-24', reason: 'RAIN', note: null }));
      if (first.dryRun || second.dryRun) throw new Error();
      expect(second.affectedSessions).toBe(0); // already a holiday
      await holidays.remove(w.admin, first.holiday.id, CONFIRM);
      expect(session('2026-12-24', kilpaukBatchId).status).toBe('SCHEDULED'); // only the global holiday covered it
      expect(session('2026-12-24')).toMatchObject({ status: 'HOLIDAY', holidayId: second.holiday.id });
    });

    it('S-44: past sessions are untouched', async () => {
      const declared = await holidays.declare(w.admin, declare({ dateFrom: '2026-12-01', dateTo: '2026-12-10' }));
      if (declared.dryRun) throw new Error();
      expect(session('2026-12-01').status).toBe('HOLIDAY');
      w.clock.advanceMinutes(3 * 24 * 60); // now Fri 4 Dec
      await holidays.remove(w.admin, declared.holiday.id, CONFIRM);
      expect(session('2026-12-01').status).toBe('HOLIDAY'); // past: stays as it was
      expect(session('2026-12-10').status).toBe('SCHEDULED');
    });

    it('S-47: a class the holiday moved to another date comes back, and the new date is dropped', async () => {
      const sessions = new SessionService({ uow: w.uow, clock: w.clock });
      holidays = new HolidayService({ uow: w.uow, clock: w.clock, sessions });
      const original = session('2026-12-24');
      const declared = await holidays.declare(w.admin, declare({ scope: 'BATCH', batchId: kkBatchId, dateFrom: '2026-12-24', moves: [{ sessionId: original.id, date: '2026-12-26', startTime: '16:00' }] }));
      if (declared.dryRun) throw new Error();
      expect(session('2026-12-26').status).toBe('SCHEDULED');
      await holidays.remove(w.admin, declared.holiday.id, CONFIRM);
      expect(session('2026-12-24')).toMatchObject({ status: 'SCHEDULED', holidayId: null, rescheduledToSessionId: null });
      expect(session('2026-12-26')).toBeUndefined();
    });

    it('unknown or already removed holidays → 404', async () => {
      await expect(holidays.remove(w.admin, 'nope', CONFIRM)).rejects.toBeInstanceOf(NotFoundError);
      const declared = await holidays.declare(w.admin, declare());
      if (declared.dryRun) throw new Error();
      await holidays.remove(w.admin, declared.holiday.id, CONFIRM);
      await expect(holidays.remove(w.admin, declared.holiday.id, CONFIRM)).rejects.toBeInstanceOf(NotFoundError);
    });
  });
});
