import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, NotFoundError } from '../../core/errors.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { auditFrom } from '../audit/audit.repository.js';
import type { IdempotencyRequest } from '../../db/idempotency.js';
import type { CoachIssueFilter, CoachIssuePriority, CoachIssueType, CoachIssueView } from './coach-issue.types.js';

export type CoachIssueRepos = Pick<Repositories, 'coachIssues' | 'coaches' | 'centers' | 'audit'>;

export interface CoachIssueInput {
  coachId: string;
  centerId?: string | null | undefined;
  type: CoachIssueType;
  priority: CoachIssuePriority;
  description: string;
}

/**
 * Faculty issues (Super Coach dashboard, "Report Faculty Issue").
 *  CI-01 Only the Super Coach reports an issue, about an existing coach who has not left.
 *  CI-02 A description is required; the centre is optional and must exist when given.
 *  CI-03 The Admin and the Super Coach read every issue; a coach never sees issues about them.
 *  CI-04 Only the Admin resolves an open issue, with a note; a resolved issue stays resolved.
 *  CI-05 Reporting and resolving are audited.
 */
export class CoachIssueService {
  constructor(private readonly deps: { uow: UnitOfWork<CoachIssueRepos>; clock: Clock }) {}

  list(filter: CoachIssueFilter): Promise<CoachIssueView[]> {
    return this.deps.uow.repos.coachIssues.list(filter); // CI-03 (the route admits staff only)
  }

  report(actor: ActorContext, input: CoachIssueInput, idempotency?: IdempotencyRequest): Promise<string> {
    return this.deps.uow.run(async ({ coachIssues, coaches, centers, audit }) => {
      const coach = await coaches.findById(input.coachId);
      if (!coach) throw new NotFoundError('Coach', input.coachId);
      if (coach.status === 'LEFT') throw new BusinessRuleError('COACH_LEFT', 'This coach has left the academy.'); // CI-01
      const description = input.description.trim();
      if (!description) throw new BusinessRuleError('DESCRIPTION_REQUIRED', 'Describe the issue.'); // CI-02
      const centerId = input.centerId ?? null;
      if (centerId && !(await centers.findById(centerId))) throw new NotFoundError('Centre', centerId);
      const id = await coachIssues.create({ coachId: input.coachId, centerId, type: input.type, priority: input.priority, description, reportedBy: actor.userId });
      await audit.append(auditFrom(actor, { action: 'coach_issue.report', entityType: 'coach_issue', entityId: id, after: { coachId: input.coachId, centerId, type: input.type, priority: input.priority } })); // CI-05
      return id;
    }, idempotency);
  }

  resolve(actor: ActorContext, id: string, note: string): Promise<void> {
    return this.deps.uow.run(async ({ coachIssues, audit }) => {
      const issue = await coachIssues.find(id);
      if (!issue) throw new NotFoundError('Coach issue', id);
      if (issue.status !== 'OPEN') throw new BusinessRuleError('ISSUE_NOT_OPEN', 'This issue is already resolved.'); // CI-04
      const resolutionNote = note.trim();
      if (!resolutionNote) throw new BusinessRuleError('NOTE_REQUIRED', 'Say how the issue was resolved.');
      await coachIssues.resolve(id, { resolvedBy: actor.userId, resolvedAt: this.deps.clock.now(), resolutionNote });
      await audit.append(auditFrom(actor, { action: 'coach_issue.resolve', entityType: 'coach_issue', entityId: id, before: { status: 'OPEN' }, after: { status: 'RESOLVED', resolutionNote } })); // CI-05
    });
  }
}
