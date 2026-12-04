import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../core/errors.js';
import type { ConfirmedChange, Page } from '../../core/pagination.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { ActiveBatchCounter } from '../scheduling/batch.repository.js';
import type { Center, CenterFilter, CenterInput, CenterRepository } from './center.repository.js';

type CenterRepos = { centers: CenterRepository; audit: AuditRepository; batches: ActiveBatchCounter };

/**
 * Centre master data (CLS-01). Permission checks happen at the route layer;
 * this service owns the business rules and the audit trail.
 */
export class CenterService {
  constructor(
    private readonly uow: UnitOfWork<CenterRepos>,
    private readonly clock: Clock,
  ) {}

  list(filter: CenterFilter): Promise<Page<Center>> {
    return this.uow.repos.centers.list(filter);
  }

  async get(id: string): Promise<Center> {
    const center = await this.uow.repos.centers.findById(id);
    if (!center) throw new NotFoundError('Centre', id);
    return center;
  }

  create(actor: ActorContext, input: CenterInput): Promise<Center> {
    return this.uow.run(async ({ centers, audit }) => {
      await this.assertNameAvailable(centers, input.name);
      const created = await centers.create(input, actor.userId);
      await audit.append(auditFrom(actor, { action: 'center.create', entityType: 'center', entityId: created.id, after: created }));
      return created;
    });
  }

  update(actor: ActorContext, id: string, input: Partial<CenterInput>): Promise<Center> {
    return this.uow.run(async ({ centers, audit }) => {
      const before = await centers.findById(id);
      if (!before) throw new NotFoundError('Centre', id);
      if (input.name && input.name.toLowerCase() !== before.name.toLowerCase()) {
        await this.assertNameAvailable(centers, input.name);
      }
      // Status has its own rules (deactivate/activate); a plain edit must never change it.
      const { status: _status, ...changes } = input;
      const after = await centers.update(id, changes);
      await audit.append(auditFrom(actor, { action: 'center.update', entityType: 'center', entityId: id, before, after }));
      return after;
    });
  }

  /**
   * Closing a branch keeps its history (batches, sessions, kids) and hides it from new batches and
   * holidays. Not allowed while open batches still run there: close them first.
   */
  deactivate(actor: ActorContext, id: string, change: ConfirmedChange): Promise<Center> {
    return this.uow.run(async ({ centers, audit, batches }) => {
      const before = await this.requireCenter(centers, id);
      if (before.status === 'INACTIVE') throw new ConflictError(`${before.name} is already inactive.`);
      if ((await batches.countActiveForCenter(id)) > 0) {
        throw new BusinessRuleError('HAS_ACTIVE_BATCHES', `${before.name} still has open batches. Close them before deactivating the centre.`);
      }
      const after = await centers.update(id, { status: 'INACTIVE' });
      await audit.append(auditFrom(actor, { action: 'center.deactivate', entityType: 'center', entityId: id, before, after, reason: change.reason }));
      return after;
    });
  }

  activate(actor: ActorContext, id: string, change: ConfirmedChange): Promise<Center> {
    return this.uow.run(async ({ centers, audit }) => {
      const before = await this.requireCenter(centers, id);
      if (before.status === 'ACTIVE') throw new ConflictError(`${before.name} is already active.`);
      const after = await centers.update(id, { status: 'ACTIVE' });
      await audit.append(auditFrom(actor, { action: 'center.activate', entityType: 'center', entityId: id, before, after, reason: change.reason }));
      return after;
    });
  }

  remove(actor: ActorContext, id: string, change: ConfirmedChange): Promise<void> {
    return this.uow.run(async ({ centers, audit, batches }) => {
      const before = await centers.findById(id);
      if (!before) throw new NotFoundError('Centre', id);
      if ((await batches.countActiveForCenter(id)) > 0) {
        throw new BusinessRuleError('HAS_ACTIVE_BATCHES', `${before.name} still has active batches. Close them before deleting the centre.`); // S-09
      }
      await centers.softDelete(id, this.clock.now());
      await audit.append(
        auditFrom(actor, { action: 'center.delete', entityType: 'center', entityId: id, before, reason: change.reason }),
      );
    });
  }

  private async requireCenter(centers: CenterRepository, id: string): Promise<Center> {
    const center = await centers.findById(id);
    if (!center) throw new NotFoundError('Centre', id);
    return center;
  }

  private async assertNameAvailable(centers: CenterRepository, name: string): Promise<void> {
    if (await centers.findByName(name)) {
      throw new ConflictError(`A centre named “${name}” already exists. Choose a different name.`);
    }
  }
}
