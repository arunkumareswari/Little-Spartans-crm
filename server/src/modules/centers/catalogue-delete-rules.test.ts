import { describe, expect, it } from 'vitest';
import { FakeClock, FakeUnitOfWork, InMemoryAudit } from '../../../test/fakes.js';
import { BusinessRuleError } from '../../core/errors.js';
import type { ProgramRepository } from '../programs/program.repository.js';
import { ProgramService } from '../programs/program.service.js';
import type { CenterRepository } from './center.repository.js';
import { CenterService } from './center.service.js';

const CONFIRM = { confirm: true as const, reason: 'No longer used' };
const actor = { userId: 'admin-1', role: 'ADMIN' as const };

function world(activeBatches: { centers: number; programs: number }) {
  const deleted: string[] = [];
  const centers = {
    findById: async (id: string) => ({ id, name: 'KK Nagar' }) as never,
    softDelete: async (id: string) => void deleted.push(`center:${id}`),
  } as unknown as CenterRepository;
  const programs = {
    findById: async (id: string) => ({ id, name: 'Movers' }) as never,
    softDelete: async (id: string) => void deleted.push(`program:${id}`),
  } as unknown as ProgramRepository;
  const batches = { countActiveForCenter: async () => activeBatches.centers, countActiveForProgram: async () => activeBatches.programs };
  const audit = new InMemoryAudit();
  const uow = new FakeUnitOfWork({ centers, programs, batches, audit });
  const clock = new FakeClock();
  return { deleted, audit, centerService: new CenterService(uow, clock), programService: new ProgramService(uow, clock) };
}

describe('S-09: centres and programs in use cannot be deleted', () => {
  it('A9: deleting a centre with an active batch fails with HAS_ACTIVE_BATCHES and changes nothing', async () => {
    const w = world({ centers: 1, programs: 0 });
    await expect(w.centerService.remove(actor, 'c1', CONFIRM)).rejects.toMatchObject({ code: 'HAS_ACTIVE_BATCHES', status: 422 });
    expect(w.deleted).toEqual([]);
    expect(w.audit.actions()).toEqual([]);
  });

  it('a centre without active batches can be deleted', async () => {
    const w = world({ centers: 0, programs: 3 });
    await w.centerService.remove(actor, 'c1', CONFIRM);
    expect(w.deleted).toEqual(['center:c1']);
  });

  it('the same rule protects programs', async () => {
    const blocked = world({ centers: 0, programs: 2 });
    await expect(blocked.programService.remove(actor, 'p1', CONFIRM)).rejects.toBeInstanceOf(BusinessRuleError);
    const free = world({ centers: 5, programs: 0 });
    await free.programService.remove(actor, 'p1', CONFIRM);
    expect(free.deleted).toEqual(['program:p1']);
  });
});
