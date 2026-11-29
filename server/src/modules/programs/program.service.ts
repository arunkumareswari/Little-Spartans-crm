import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../core/errors.js';
import type { ConfirmedChange, Page } from '../../core/pagination.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { ActiveBatchCounter } from '../scheduling/batch.repository.js';
import type { Program, ProgramFilter, ProgramInput, ProgramRepository } from './program.repository.js';

type ProgramRepos = { programs: ProgramRepository; audit: AuditRepository; batches: ActiveBatchCounter };

/** Program master data (CLS-03): name, age band, duration. */
export class ProgramService {
  constructor(
    private readonly uow: UnitOfWork<ProgramRepos>,
    private readonly clock: Clock,
  ) {}

  list(filter: ProgramFilter): Promise<Page<Program>> {
    return this.uow.repos.programs.list(filter);
  }

  async get(id: string): Promise<Program> {
    const program = await this.uow.repos.programs.findById(id);
    if (!program) throw new NotFoundError('Program', id);
    return program;
  }

  create(actor: ActorContext, input: ProgramInput): Promise<Program> {
    assertValidAgeBand(input.minAgeMonths, input.maxAgeMonths);
    return this.uow.run(async ({ programs, audit }) => {
      await this.assertNameAvailable(programs, input.name);
      const created = await programs.create(input, actor.userId);
      await audit.append(auditFrom(actor, { action: 'program.create', entityType: 'program', entityId: created.id, after: created }));
      return created;
    });
  }

  update(actor: ActorContext, id: string, input: Partial<ProgramInput>): Promise<Program> {
    return this.uow.run(async ({ programs, audit }) => {
      const before = await programs.findById(id);
      if (!before) throw new NotFoundError('Program', id);
      assertValidAgeBand(input.minAgeMonths ?? before.minAgeMonths, input.maxAgeMonths ?? before.maxAgeMonths);
      if (input.name && input.name.toLowerCase() !== before.name.toLowerCase()) {
        await this.assertNameAvailable(programs, input.name);
      }
      const after = await programs.update(id, input);
      await audit.append(auditFrom(actor, { action: 'program.update', entityType: 'program', entityId: id, before, after }));
      return after;
    });
  }

  remove(actor: ActorContext, id: string, change: ConfirmedChange): Promise<void> {
    return this.uow.run(async ({ programs, audit, batches }) => {
      const before = await programs.findById(id);
      if (!before) throw new NotFoundError('Program', id);
      if ((await batches.countActiveForProgram(id)) > 0) {
        throw new BusinessRuleError('HAS_ACTIVE_BATCHES', `${before.name} still has active batches. Close them before deleting the program.`); // S-09
      }
      await programs.softDelete(id, this.clock.now());
      await audit.append(
        auditFrom(actor, { action: 'program.delete', entityType: 'program', entityId: id, before, reason: change.reason }),
      );
    });
  }

  private async assertNameAvailable(programs: ProgramRepository, name: string): Promise<void> {
    if (await programs.findByName(name)) throw new ConflictError(`A program named “${name}” already exists. Choose a different name.`);
  }
}

/** Age band is [min, max) in months, e.g. Graspers 18–30. */
export function assertValidAgeBand(minAgeMonths: number, maxAgeMonths: number): void {
  if (minAgeMonths < 0 || maxAgeMonths <= minAgeMonths) {
    throw new BusinessRuleError(
      'INVALID_AGE_BAND',
      'Maximum age must be greater than minimum age',
      { minAgeMonths, maxAgeMonths },
    );
  }
}
