import { beforeEach, describe, expect, it } from 'vitest';
import { KK_NAGAR, MOVERS, schedulingWorld, type SchedulingWorld } from '../../../test/scheduling-fakes.js';
import { NotFoundError, ValidationError } from '../../core/errors.js';
import { BatchService } from './batch.service.js';
import { HolidayService } from './holiday.service.js';
import { SessionGenerator } from './session-generator.js';
import { SessionService } from './session.service.js';

const CONFIRM = { confirm: true as const, reason: 'Coach unavailable' };

describe('SessionService', () => {
  let w: SchedulingWorld;
  let service: SessionService;
  let holidays: HolidayService;
  let batchId: string;

  beforeEach(async () => {
    w = schedulingWorld();
    const batches = new BatchService({ uow: w.uow, generator: new SessionGenerator(w.clock), dependencies: w.dependencies, clock: w.clock });
    batchId = (await batches.create(w.admin, { programId: MOVERS, centerId: KK_NAGAR, daysOfWeek: [2, 4], startTime: '16:00', endTime: '17:00', capacity: 12, validFrom: '2026-12-01', validTo: null })).batch.id;
    service = new SessionService({ uow: w.uow, clock: w.clock });
    holidays = new HolidayService({ uow: w.uow, clock: w.clock });
  });
  const at = (date: string) => w.classSessions.sessions.find((s) => s.sessionDate === date && s.batchId === batchId)!;

  describe('cancel (S-50, S-54)', () => {
    it('A5: cancels with a comp-credit flag, writes the event and an audit row with the reason', async () => {
      const cancelled = await service.cancel(w.admin, at('2026-12-08').id, CONFIRM, { grantCompCredit: true });
      expect(cancelled).toMatchObject({ status: 'CANCELLED', cancelReason: 'Coach unavailable', compCreditGranted: true });
      expect(cancelled.cancelledAt).toEqual(w.clock.now());
      expect(w.events.ofType('SESSION_CANCELLED')).toEqual([{ type: 'SESSION_CANCELLED', payload: { sessionId: at('2026-12-08').id, compCreditGranted: true } }]);
      expect(w.audit.entries.at(-1)).toMatchObject({ action: 'session.cancel', reason: 'Coach unavailable', entityId: at('2026-12-08').id });
    });

    it('no comp credit unless asked for', async () => {
      const cancelled = await service.cancel(w.admin, at('2026-12-08').id, CONFIRM, {});
      expect(cancelled.compCreditGranted).toBe(false);
    });

    it("today's session can be cancelled; yesterday's cannot", async () => {
      await expect(service.cancel(w.admin, at('2026-12-01').id, CONFIRM, {})).resolves.toMatchObject({ status: 'CANCELLED' });
      w.clock.advanceMinutes(24 * 60); // Wed 2 Dec
      await expect(service.cancel(w.admin, at('2026-12-03').id, CONFIRM, {})).resolves.toBeDefined();
      w.classSessions.sessions.find((s) => s.sessionDate === '2026-12-01')!.status = 'SCHEDULED';
      await expect(service.cancel(w.admin, at('2026-12-01').id, CONFIRM, {})).rejects.toMatchObject({ code: 'SESSION_NOT_CANCELLABLE', status: 422 });
    });

    it('only SCHEDULED sessions can be cancelled', async () => {
      await service.cancel(w.admin, at('2026-12-08').id, CONFIRM, {});
      await expect(service.cancel(w.admin, at('2026-12-08').id, CONFIRM, {})).rejects.toMatchObject({ code: 'SESSION_NOT_CANCELLABLE' });
      await holidays.declare(w.admin, { scope: 'GLOBAL', dateFrom: '2026-12-10', dateTo: '2026-12-10', reason: 'PUBLIC' });
      await expect(service.cancel(w.admin, at('2026-12-10').id, CONFIRM, {})).rejects.toMatchObject({ code: 'SESSION_NOT_CANCELLABLE' });
    });

    it('unknown session → 404', async () => {
      await expect(service.cancel(w.admin, 'nope', CONFIRM, {})).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('reschedule (S-51 … S-54)', () => {
    it('A6: moves Thu 10 Dec to Sat 12 Dec 10:00; batch duration gives 10:00–11:00 IST', async () => {
      const { from, to } = await service.reschedule(w.admin, at('2026-12-10').id, CONFIRM, { date: '2026-12-12', startTime: '10:00' });
      expect(from).toMatchObject({ status: 'RESCHEDULED', sessionDate: '2026-12-10' });
      expect(to).toMatchObject({ origin: 'RESCHEDULE', occurrenceDate: null, status: 'SCHEDULED', sessionDate: '2026-12-12', startAt: new Date('2026-12-12T04:30:00Z'), endAt: new Date('2026-12-12T05:30:00Z') });
      expect(w.classSessions.sessions.find((s) => s.id === from.id)!.rescheduledToSessionId).toBe(to.id);
      expect(w.events.ofType('SESSION_RESCHEDULED')).toEqual([{ type: 'SESSION_RESCHEDULED', payload: { fromSessionId: from.id, toSessionId: to.id } }]);
      expect(w.audit.entries.at(-1)).toMatchObject({ action: 'session.reschedule', reason: 'Coach unavailable' });
    });

    it('an explicit end time is used and must be valid', async () => {
      const { to } = await service.reschedule(w.admin, at('2026-12-10').id, CONFIRM, { date: '2026-12-12', startTime: '10:00', endTime: '11:30' });
      expect(to.endAt).toEqual(new Date('2026-12-12T06:00:00Z'));
      await expect(service.reschedule(w.admin, at('2026-12-15').id, CONFIRM, { date: '2026-12-12', startTime: '10:00', endTime: '10:10' })).rejects.toMatchObject({ details: [{ path: 'endTime' }] });
      await expect(service.reschedule(w.admin, at('2026-12-15').id, CONFIRM, { date: '2026-12-12', startTime: '23:30' })).rejects.toMatchObject({ details: [{ path: 'endTime' }] }); // would pass midnight
    });

    it('S-51: the target cannot be in the past', async () => {
      await expect(service.reschedule(w.admin, at('2026-12-10').id, CONFIRM, { date: '2026-11-30', startTime: '10:00' })).rejects.toMatchObject({ details: [{ path: 'date' }] });
      await expect(service.reschedule(w.admin, at('2026-12-10').id, CONFIRM, { date: '2026-12-01', startTime: '09:00' })).rejects.toMatchObject({ details: [{ path: 'startTime' }] }); // 09:00 today is gone
      await expect(service.reschedule(w.admin, at('2026-12-10').id, CONFIRM, { date: '2026-12-01', startTime: '18:00' })).resolves.toBeDefined();
    });

    it('S-51: only sessions that have not started can be moved', async () => {
      w.clock.advanceMinutes(7 * 60); // 17:00 IST: today 16:00 session has started
      await expect(service.reschedule(w.admin, at('2026-12-01').id, CONFIRM, { date: '2026-12-05', startTime: '10:00' })).rejects.toMatchObject({ code: 'SESSION_NOT_RESCHEDULABLE', status: 422 });
    });

    it('A7 + S-52: a holiday date is refused', async () => {
      await holidays.declare(w.admin, { scope: 'GLOBAL', dateFrom: '2026-12-12', dateTo: '2026-12-12', reason: 'RAIN' });
      await expect(service.reschedule(w.admin, at('2026-12-15').id, CONFIRM, { date: '2026-12-12', startTime: '10:00' })).rejects.toMatchObject({ code: 'TARGET_IS_HOLIDAY', status: 422 });
    });

    it('S-52: a clash with another SCHEDULED session of the same batch is refused; moving within itself is fine', async () => {
      await expect(service.reschedule(w.admin, at('2026-12-10').id, CONFIRM, { date: '2026-12-08', startTime: '16:30' })).rejects.toMatchObject({ code: 'TARGET_CLASH' });
      await expect(service.reschedule(w.admin, at('2026-12-10').id, CONFIRM, { date: '2026-12-10', startTime: '16:30' })).resolves.toBeDefined();
    });

    it('S-53: a rescheduled-to session can be moved again or cancelled', async () => {
      const first = await service.reschedule(w.admin, at('2026-12-10').id, CONFIRM, { date: '2026-12-12', startTime: '10:00' });
      const second = await service.reschedule(w.admin, first.to.id, CONFIRM, { date: '2026-12-13', startTime: '10:00' });
      expect(second.from.status).toBe('RESCHEDULED');
      await expect(service.cancel(w.admin, second.to.id, CONFIRM, {})).resolves.toMatchObject({ status: 'CANCELLED' });
      await expect(service.reschedule(w.admin, first.from.id, CONFIRM, { date: '2026-12-14', startTime: '10:00' })).rejects.toMatchObject({ code: 'SESSION_NOT_RESCHEDULABLE' });
    });
  });

  describe('read side', () => {
    it('get shows the links between a moved session and its replacement', async () => {
      const { from, to } = await service.reschedule(w.admin, at('2026-12-10').id, CONFIRM, { date: '2026-12-12', startTime: '10:00' });
      expect((await service.get(from.id)).rescheduledTo).toMatchObject({ id: to.id, sessionDate: '2026-12-12' });
      expect((await service.get(to.id)).rescheduledFrom).toMatchObject({ id: from.id, sessionDate: '2026-12-10' });
      await expect(service.get('nope')).rejects.toBeInstanceOf(NotFoundError);
    });

    it('list needs a range of at most 62 days', async () => {
      expect(await service.list({ from: '2026-12-01', to: '2026-12-07' })).toHaveLength(2); // Tue 1 and Thu 3 Dec
      await expect(service.list({ from: '2026-12-01', to: '2027-02-02' })).rejects.toBeInstanceOf(ValidationError); // 63 days later
      await expect(service.list({ from: '2026-12-01', to: '2027-02-01' })).resolves.toBeDefined(); // exactly 62 days later
      await expect(service.list({ from: '2026-12-01', to: '2027-01-31' })).resolves.toBeDefined(); // exactly 61 days later
      await expect(service.list({ from: '2026-12-07', to: '2026-12-01' })).rejects.toBeInstanceOf(ValidationError);
    });
  });
});
