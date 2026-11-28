import type { ActorContext, Clock } from '../../core/context.js';
import { ConflictError, NotFoundError } from '../../core/errors.js';
import type { ConfirmedChange, Page } from '../../core/pagination.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { Center, CenterFilter, CenterInput, CenterRepository } from './center.repository.js';

type CenterRepos = { centers: CenterRepository; audit: AuditRepository };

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
      const after = await centers.update(id, input);
      await audit.append(auditFrom(actor, { action: 'center.update', entityType: 'center', entityId: id, before, after }));
      return after;
    });
  }

  remove(actor: ActorContext, id: string, change: ConfirmedChange): Promise<void> {
    return this.uow.run(async ({ centers, audit }) => {
      const before = await centers.findById(id);
      if (!before) throw new NotFoundError('Centre', id);
      // TODO(batches module): block deletion while the centre has active batches (LLD 2.5).
      await centers.softDelete(id, this.clock.now());
      await audit.append(
        auditFrom(actor, { action: 'center.delete', entityType: 'center', entityId: id, before, reason: change.reason }),
      );
    });
  }

  private async assertNameAvailable(centers: CenterRepository, name: string): Promise<void> {
    if (await centers.findByName(name)) {
      throw new ConflictError(`A centre named “${name}” already exists. Choose a different name.`);
    }
  }
}
