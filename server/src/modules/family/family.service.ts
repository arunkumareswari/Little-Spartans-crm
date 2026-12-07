import type { ActorContext } from '../../core/context.js';
import { ForbiddenError } from '../../core/errors.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import type { FamilyChild } from './family.repository.js';

export type FamilyRepos = Pick<Repositories, 'family'>;

/** FM-01: a parent sees only the children they are guardian of. */
export class FamilyService {
  constructor(private readonly deps: { uow: UnitOfWork<FamilyRepos> }) {}

  children(actor: ActorContext): Promise<FamilyChild[]> {
    if (actor.role !== 'PARENT') throw new ForbiddenError();
    return this.deps.uow.repos.family.childrenOf(actor.userId);
  }
}
