import type { Clock } from '../../core/context.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import type { AuditRepository } from '../audit/audit.repository.js';
import type { DomainEventRepository } from '../events/domain-event.repository.js';
import type { DemoRepository } from './demo.repository.js';
import { isDueToBeLost, lostCutoff } from './lead-rules.js';
import type { LeadRepository } from './lead.repository.js';
import { SYSTEM_ACTOR } from './lead.service.js';

type AgeingRepos = { leads: LeadRepository; demos: DemoRepository; audit: AuditRepository; events: DomainEventRepository };

export const LOST_NO_RESPONSE_REASON = 'No response for 30 days';

/**
 * Nightly rule L-06 / BR-02 (PLAT-04): an open lead with no response for 30 days becomes Lost.
 * Idempotent: every lead is re-checked inside its own transaction, so running twice or while an admin
 * works on the same lead is safe. "Stale" (14 days) is derived on read and needs no job.
 */
export class LeadAgeingService {
  constructor(
    private readonly uow: UnitOfWork<AgeingRepos>,
    private readonly clock: Clock,
  ) {}

  async markLost(batchSize = 100): Promise<number> {
    const now = this.clock.now();
    let marked = 0;
    for (;;) {
      const due = await this.uow.repos.leads.findDueForLost(lostCutoff(now), batchSize);
      if (due.length === 0) return marked;
      let progressed = 0;
      for (const candidate of due) {
        const done = await this.uow.run(async (repos) => {
          const lead = await repos.leads.findById(candidate.id);
          if (!lead || !isDueToBeLost(lead, now)) return false; // changed since the query
          const live = await repos.demos.findLiveForLead(lead.id);
          if (live) {
            await repos.demos.transition(live.id, ['BOOKED'], { status: 'CANCELLED', cancelReason: LOST_NO_RESPONSE_REASON });
            await repos.events.append('DEMO_CANCELLED', { demoId: live.id, leadId: lead.id });
          }
          await repos.leads.applyStage(lead.id, { stage: 'LOST', lostReason: LOST_NO_RESPONSE_REASON });
          await repos.leads.addActivity({ leadId: lead.id, type: 'SYSTEM', body: LOST_NO_RESPONSE_REASON, countsAsResponse: false, actorUserId: null });
          await repos.audit.append({
            ...SYSTEM_ACTOR,
            action: 'lead.auto_lost',
            entityType: 'lead',
            entityId: lead.id,
            before: { stage: lead.stage },
            after: { stage: 'LOST' },
            reason: LOST_NO_RESPONSE_REASON,
          });
          await repos.events.append('LEAD_LOST', { leadId: lead.id, reason: 'NO_RESPONSE_30_DAYS' });
          return true;
        });
        if (done) progressed += 1;
      }
      marked += progressed;
      if (progressed === 0 || due.length < batchSize) return marked; // nothing left that we can change
    }
  }
}
