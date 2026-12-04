/**
 * Later modules attach data to sessions (demo bookings, rosters, coach
 * assignments, attendance). When a batch schedule changes, sessions that carry
 * such data must be cancelled instead of deleted (plan S-32).
 *
 * Module 1 ships the contract and a no-op implementation; Modules 2, 3, 4 and 5
 * each add a checker and the composition root combines them.
 */
export interface SessionDependencies {
  /** Returns the ids (from the given list) that have dependent data. */
  hasDependents(sessionIds: string[]): Promise<Set<string>>;
}

/** Several checkers as one: a session has dependents when any of them says so. */
export class CompositeDependencies implements SessionDependencies {
  constructor(private readonly checkers: readonly SessionDependencies[]) {}

  async hasDependents(sessionIds: string[]): Promise<Set<string>> {
    const all = new Set<string>();
    for (const checker of this.checkers) for (const id of await checker.hasDependents(sessionIds)) all.add(id);
    return all;
  }
}

export class NoDependencies implements SessionDependencies {
  async hasDependents(): Promise<Set<string>> {
    return new Set();
  }
}
