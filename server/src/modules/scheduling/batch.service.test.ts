import { beforeEach, describe, expect, it } from 'vitest';
import { GRASPERS, KILPAUK, KK_NAGAR, MOVERS, schedulingWorld, type SchedulingWorld } from '../../../test/scheduling-fakes.js';
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '../../core/errors.js';
import { BatchService, type CreateBatchInput } from './batch.service.js';
import { SessionGenerator } from './session-generator.js';

const CONFIRM = { confirm: true as const, reason: 'Timetable changed' };
const input = (over: Partial<CreateBatchInput> = {}): CreateBatchInput => ({
  programId: MOVERS, centerId: KK_NAGAR, daysOfWeek: [4, 2], startTime: '16:00', endTime: '17:00', capacity: 12, validFrom: '2026-12-01', validTo: null, ...over,
});

describe('BatchService', () => {
  let w: SchedulingWorld;
  let service: BatchService;
  beforeEach(() => {
    w = schedulingWorld();
    service = new BatchService({ uow: w.uow, generator: new SessionGenerator(w.clock), dependencies: w.dependencies, clock: w.clock });
  });
  const dates = (status?: string) => w.classSessions.sessions.filter((s) => !status || s.status === status).map((s) => s.sessionDate).sort();

  describe('create', () => {
    it('A1 + S-06: names the batch from program and schedule, generates 17 sessions, audits', async () => {
      const { batch, generatedSessions } = await service.create(w.admin, input());
      expect(batch.name).toBe('Multi-Sports Movers · Tue/Thu 16:00');
      expect(batch.daysOfWeek).toEqual([2, 4]); // S-01 sorted
      expect(generatedSessions).toBe(17);
      expect(batch.upcomingSessions).toBe(17);
      expect(w.audit.actions()).toEqual(['batch.create']);
    });

    it('S-01..S-04: invalid shapes are rejected with field errors and nothing is saved', async () => {
      await expect(service.create(w.admin, input({ daysOfWeek: [] }))).rejects.toBeInstanceOf(ValidationError);
      await expect(service.create(w.admin, input({ capacity: 41 }))).rejects.toBeInstanceOf(ValidationError);
      await expect(service.create(w.admin, input({ endTime: '16:10' }))).rejects.toBeInstanceOf(ValidationError);
      await expect(service.create(w.admin, input({ validTo: '2026-11-01' }))).rejects.toBeInstanceOf(ValidationError);
      expect(w.batches.batches).toHaveLength(0);
    });

    it('S-05: program and centre must exist and be active', async () => {
      await expect(service.create(w.admin, input({ programId: 'nope' }))).rejects.toMatchObject({ details: [{ path: 'programId' }] });
      await expect(service.create(w.admin, input({ centerId: 'nope' }))).rejects.toMatchObject({ details: [{ path: 'centerId' }] });
    });

    it('S-06: a name must be unique among non-closed batches of the same centre (case-insensitive)', async () => {
      await service.create(w.admin, input({ name: 'Saturday Stars' }));
      await expect(service.create(w.admin, input({ name: 'saturday stars' }))).rejects.toBeInstanceOf(ConflictError);
      await expect(service.create(w.admin, input({ name: 'Saturday Stars', centerId: KILPAUK }))).resolves.toBeDefined();
    });

    it('S-10: overlapping batches at the same centre and time are allowed', async () => {
      await service.create(w.admin, input());
      await expect(service.create(w.admin, input({ programId: GRASPERS }))).resolves.toBeDefined();
    });
  });

  describe('update (S-30 … S-34)', () => {
    it('A4: changing the schedule replaces future sessions, keeps today, honours holidays and writes one event', async () => {
      const { batch } = await service.create(w.admin, input());
      const holiday = await w.holidays.create({ scope: 'GLOBAL', centerId: null, batchId: null, dateFrom: '2026-12-23', dateTo: '2026-12-24', reason: 'PUBLIC', note: null }, 'a');
      // The holiday is declared after generation: Thu 24 Dec becomes HOLIDAY.
      await w.classSessions.setHoliday(w.classSessions.sessions.filter((s) => s.sessionDate === '2026-12-24').map((s) => s.id), holiday.id);

      const result = await service.update(w.admin, batch.id, { daysOfWeek: [1, 3], startTime: '17:00', endTime: '18:00' }, CONFIRM);

      expect(result.removedSessions).toBe(16); // Tue/Thu 3 Dec … 26 Jan (S-30: today's 1 Dec stays)
      expect(result.addedSessions).toBe(16); // Mon/Wed 2 Dec … 25 Jan
      expect(dates()).toContain('2026-12-01'); // today untouched, still Tue 16:00
      expect(w.classSessions.sessions.find((s) => s.sessionDate === '2026-12-01')!.startAt).toEqual(new Date('2026-12-01T10:30:00Z'));
      expect(dates()).not.toContain('2026-12-24');
      const wed23 = w.classSessions.sessions.find((s) => s.sessionDate === '2026-12-23')!;
      expect(wed23).toMatchObject({ status: 'HOLIDAY', holidayId: holiday.id, startAt: new Date('2026-12-23T11:30:00Z') }); // S-23 at 17:00 IST
      const events = w.events.ofType('BATCH_SCHEDULE_CHANGED');
      expect(events).toHaveLength(1);
      expect(events[0]!.payload).toMatchObject({ batchId: batch.id, timeChanged: true });
      expect((events[0]!.payload.removedDates as string[])).toContain('2026-12-24');
      expect(w.audit.actions()).toContain('batch.update');
      expect(w.audit.entries.at(-1)).toMatchObject({ reason: 'Timetable changed' });
    });

    it('S-31: a time-only change keeps the same rows and moves them to the new time', async () => {
      const { batch } = await service.create(w.admin, input());
      const idsBefore = w.classSessions.sessions.filter((s) => s.sessionDate > '2026-12-01').map((s) => s.id);
      const result = await service.update(w.admin, batch.id, { startTime: '17:30', endTime: '18:30' }, CONFIRM);
      expect(result).toMatchObject({ removedSessions: 0, addedSessions: 0 });
      const after = w.classSessions.sessions.filter((s) => s.sessionDate > '2026-12-01');
      expect(after.map((s) => s.id)).toEqual(idsBefore);
      expect(after[0]!.startAt).toEqual(new Date('2026-12-03T12:00:00Z'));
      expect(w.events.ofType('BATCH_SCHEDULE_CHANGED')[0]!.payload).toMatchObject({ timeChanged: true, removedDates: [], addedDates: [] });
    });

    it('S-30: cancelled, rescheduled and moved-to sessions are never touched', async () => {
      const { batch } = await service.create(w.admin, input());
      const [cancelled, moved] = w.classSessions.sessions.filter((s) => s.sessionDate > '2026-12-01');
      await w.classSessions.cancel(cancelled!.id, { reason: 'Rain', at: new Date(), by: 'a', compCreditGranted: false });
      await w.classSessions.markRescheduled(moved!.id, 'x');
      const extra = await w.classSessions.create({ batchId: batch.id, origin: 'RESCHEDULE', occurrenceDate: null, sessionDate: '2026-12-12', startAt: new Date('2026-12-12T04:30:00Z'), endAt: new Date('2026-12-12T05:30:00Z'), status: 'SCHEDULED', holidayId: null });
      await service.update(w.admin, batch.id, { daysOfWeek: [1] }, CONFIRM);
      const byId = new Map(w.classSessions.sessions.map((s) => [s.id, s]));
      expect(byId.get(cancelled!.id)!.status).toBe('CANCELLED');
      expect(byId.get(moved!.id)!.status).toBe('RESCHEDULED');
      expect(byId.get(extra.id)!.status).toBe('SCHEDULED');
    });

    it('S-32: sessions with dependent data are cancelled instead of deleted', async () => {
      const { batch } = await service.create(w.admin, input());
      const thu = w.classSessions.sessions.find((s) => s.sessionDate === '2026-12-03')!;
      w.dependencies.withData.add(thu.id);
      const result = await service.update(w.admin, batch.id, { daysOfWeek: [1, 3] }, CONFIRM);
      expect(result.removedSessions).toBe(16);
      expect(w.classSessions.sessions.find((s) => s.id === thu.id)).toMatchObject({ status: 'CANCELLED', cancelReason: 'Batch schedule changed' });
      expect(w.classSessions.sessions.filter((s) => s.sessionDate > '2026-12-01' && s.status === 'SCHEDULED' && s.origin === 'REGULAR').every((s) => [1, 3].includes(new Date(s.sessionDate).getUTCDay()))).toBe(true);
    });

    it('shortening validTo removes the sessions after it (S-31)', async () => {
      const { batch } = await service.create(w.admin, input());
      const result = await service.update(w.admin, batch.id, { validTo: '2026-12-15' }, CONFIRM);
      expect(dates().at(-1)).toBe('2026-12-15');
      expect(result.removedSessions).toBe(17 - 5); // 1,3,8,10,15 Dec remain
    });

    it('a change that alters no session writes no event (name or capacity only)', async () => {
      const { batch } = await service.create(w.admin, input());
      await service.update(w.admin, batch.id, { capacity: 20, name: 'Movers Evening' }, CONFIRM);
      expect(w.events.ofType('BATCH_SCHEDULE_CHANGED')).toHaveLength(0);
      expect(w.batches.batches[0]).toMatchObject({ capacity: 20, name: 'Movers Evening' });
    });

    it('S-06: renaming to an existing name conflicts', async () => {
      await service.create(w.admin, input({ name: 'A Batch' }));
      const { batch } = await service.create(w.admin, input({ name: 'B Batch' }));
      await expect(service.update(w.admin, batch.id, { name: 'a batch' }, CONFIRM)).rejects.toBeInstanceOf(ConflictError);
    });

    it('invalid merged shapes are rejected before anything changes', async () => {
      const { batch } = await service.create(w.admin, input());
      await expect(service.update(w.admin, batch.id, { endTime: '15:00' }, CONFIRM)).rejects.toBeInstanceOf(ValidationError);
      expect(w.classSessions.sessions).toHaveLength(17);
    });

    it('an auto-generated name follows the schedule; a custom name is kept; resending the same name is not a rename', async () => {
      const auto = (await service.create(w.admin, input())).batch; // "Multi-Sports Movers · Tue/Thu 16:00"
      const custom = (await service.create(w.admin, input({ name: 'Saturday Stars', daysOfWeek: [6] }))).batch;

      const moved = await service.update(w.admin, auto.id, { daysOfWeek: [1, 3], startTime: '17:00', endTime: '18:00', name: auto.name }, CONFIRM);
      expect(moved.batch.name).toBe('Multi-Sports Movers · Mon/Wed 17:00');

      const kept = await service.update(w.admin, custom.id, { daysOfWeek: [7] }, CONFIRM);
      expect(kept.batch.name).toBe('Saturday Stars');

      const renamed = await service.update(w.admin, moved.batch.id, { name: 'Evening Movers', daysOfWeek: [2] }, CONFIRM);
      expect(renamed.batch.name).toBe('Evening Movers');
      const afterRename = await service.update(w.admin, moved.batch.id, { daysOfWeek: [5] }, CONFIRM);
      expect(afterRename.batch.name).toBe('Evening Movers'); // now custom, no longer auto
    });

    it('a name that is only a capacity or validity change stays as it is', async () => {
      const { batch } = await service.create(w.admin, input());
      const result = await service.update(w.admin, batch.id, { capacity: 20 }, CONFIRM);
      expect(result.batch.name).toBe('Multi-Sports Movers · Tue/Thu 16:00');
    });

    it('centre and program cannot be changed here (no rule defines what happens to sessions)', async () => {
      const { batch } = await service.create(w.admin, input());
      await expect(service.update(w.admin, batch.id, { centerId: KILPAUK }, CONFIRM)).rejects.toMatchObject({ code: 'BATCH_IDENTITY_LOCKED' });
      await expect(service.update(w.admin, batch.id, { programId: GRASPERS }, CONFIRM)).rejects.toMatchObject({ code: 'BATCH_IDENTITY_LOCKED' });
    });

    it('unknown batch → 404', async () => {
      await expect(service.update(w.admin, 'nope', { capacity: 5 }, CONFIRM)).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('close (S-08)', () => {
    it('closes the batch, removes future sessions and blocks further edits', async () => {
      const { batch } = await service.create(w.admin, input());
      const closed = await service.close(w.admin, batch.id, CONFIRM);
      expect(closed.status).toBe('CLOSED');
      expect(dates()).toEqual(['2026-12-01']); // today's session stays (S-30)
      expect(w.audit.actions()).toContain('batch.close');
      await expect(service.update(w.admin, batch.id, { capacity: 5 }, CONFIRM)).rejects.toMatchObject({ code: 'BATCH_CLOSED' });
      await expect(service.close(w.admin, batch.id, CONFIRM)).rejects.toMatchObject({ code: 'BATCH_CLOSED' });
    });

    it('sessions with dependents are cancelled, not deleted', async () => {
      const { batch } = await service.create(w.admin, input());
      const thu = w.classSessions.sessions.find((s) => s.sessionDate === '2026-12-03')!;
      w.dependencies.withData.add(thu.id);
      await service.close(w.admin, batch.id, CONFIRM);
      expect(w.classSessions.sessions.map((s) => s.status).sort()).toEqual(['CANCELLED', 'SCHEDULED']);
    });
  });

  it('S-09 helper: active batches are counted per centre and program, closed ones are not', async () => {
    const { batch } = await service.create(w.admin, input());
    expect(await w.batches.countActiveForCenter(KK_NAGAR)).toBe(1);
    expect(await w.batches.countActiveForProgram(MOVERS)).toBe(1);
    await service.close(w.admin, batch.id, CONFIRM);
    expect(await w.batches.countActiveForCenter(KK_NAGAR)).toBe(0);
    expect(BusinessRuleError).toBeDefined();
  });
});
