import { describe, expect, it } from 'vitest';
import { FakeClock, FakeUnitOfWork, InMemoryAudit } from '../../../test/fakes.js';
import type { Center, CenterRepository } from './center.repository.js';
import { CenterService } from './center.service.js';

const CONFIRM = { confirm: true as const, reason: 'Branch closed for renovation' };
const actor = { userId: 'admin-1', role: 'ADMIN' as const };

function world(activeBatches = 0, status: Center['status'] = 'ACTIVE') {
  const center = { id: 'c1', name: 'KK Nagar', address: 'Munusamy Salai', status } as Center;
  const updates: Partial<Center>[] = [];
  const centers = {
    findById: async (id: string) => (id === center.id ? { ...center } : null),
    update: async (_id: string, patch: Partial<Center>) => {
      updates.push(patch);
      Object.assign(center, patch);
      return { ...center };
    },
    findByName: async () => null,
  } as unknown as CenterRepository;
  const batches = { countActiveForCenter: async () => activeBatches, countActiveForProgram: async () => 0 };
  const audit = new InMemoryAudit();
  const service = new CenterService(new FakeUnitOfWork({ centers, audit, batches }), new FakeClock());
  return { service, center, updates, audit };
}

describe('CenterService: deactivate and activate (a branch closes without losing history)', () => {
  it('deactivates a centre that has no open batches, records the reason', async () => {
    const w = world(0);
    const result = await w.service.deactivate(actor, 'c1', CONFIRM);
    expect(result.status).toBe('INACTIVE');
    expect(w.audit.entries).toEqual([
      expect.objectContaining({ action: 'center.deactivate', entityId: 'c1', reason: 'Branch closed for renovation', before: expect.objectContaining({ status: 'ACTIVE' }) }),
    ]);
  });

  it('refuses while the centre still has open batches, and changes nothing', async () => {
    const w = world(2);
    await expect(w.service.deactivate(actor, 'c1', CONFIRM)).rejects.toMatchObject({ code: 'HAS_ACTIVE_BATCHES', status: 422 });
    expect(w.center.status).toBe('ACTIVE');
    expect(w.updates).toEqual([]);
    expect(w.audit.entries).toEqual([]);
  });

  it('is a conflict to deactivate an inactive centre or activate an active one', async () => {
    await expect(world(0, 'INACTIVE').service.deactivate(actor, 'c1', CONFIRM)).rejects.toMatchObject({ status: 409 });
    await expect(world(0, 'ACTIVE').service.activate(actor, 'c1', CONFIRM)).rejects.toMatchObject({ status: 409 });
  });

  it('reactivates an inactive centre (audited with the reason)', async () => {
    const w = world(0, 'INACTIVE');
    const result = await w.service.activate(actor, 'c1', { confirm: true, reason: 'Reopened' });
    expect(result.status).toBe('ACTIVE');
    expect(w.audit.entries[0]).toMatchObject({ action: 'center.activate', reason: 'Reopened' });
  });

  it('unknown centre → 404', async () => {
    await expect(world().service.deactivate(actor, 'nope', CONFIRM)).rejects.toMatchObject({ status: 404 });
  });

  it('a normal edit can never change the status (only deactivate/activate can)', async () => {
    const w = world(0);
    await w.service.update(actor, 'c1', { address: 'New address', status: 'INACTIVE' });
    expect(w.updates).toEqual([{ address: 'New address' }]);
    expect(w.center.status).toBe('ACTIVE');
  });
});
