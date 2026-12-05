import type { ActorContext, Clock } from '../../core/context.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { ExportEntity, ExportFilter, ExportRow, ReportsRepository } from './reports.repository.js';

type Repos = { reports: ReportsRepository; audit: AuditRepository };

/** A spreadsheet runs a cell that starts like a formula; keep such text as text. Phone numbers stay as they are. */
export const safeCell = (value: string) => (/^[=@\t\r]|^[+-](?![\d\s]*$)/.test(value) ? `'${value}` : value);

export class ReportsService {
  constructor(private readonly uow: UnitOfWork<Repos>, private readonly clock: Clock) {}

  /** BI-01 / BI-02: the counts the analytics screen shows, with the last six months of new children. */
  summary() {
    const now = this.clock.now();
    return this.uow.repos.reports.summary(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)), todayIst(now));
  }

  /** EX-01: every download of personal data is recorded; EX-02: no cell can act as a spreadsheet formula. */
  async export(actor: ActorContext, entity: ExportEntity, filter: ExportFilter): Promise<ExportRow[]> {
    const rows = await this.uow.repos.reports.rows(entity, filter);
    await this.uow.repos.audit.append(auditFrom(actor, { action: 'data.export', entityType: 'export', entityId: null, after: { entity, ...filter, rows: rows.length } }));
    return rows.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, safeCell(value)])));
  }
}
