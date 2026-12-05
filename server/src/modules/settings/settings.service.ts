import type { ActorContext } from '../../core/context.js';
import { BusinessRuleError } from '../../core/errors.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { auditFrom, type AuditReadRepository, type AuditRepository } from '../audit/audit.repository.js';
import type { SettingsRepository } from './settings.repository.js';

type Repos = { settings: SettingsRepository; audit: AuditRepository; auditLog: AuditReadRepository };
const ACADEMIC_YEAR = 'academic_year';

export class SettingsService {
  constructor(private readonly uow: UnitOfWork<Repos>) {}

  async academicYear(): Promise<{ academicYear: string | null }> {
    return { academicYear: await this.uow.repos.settings.get(ACADEMIC_YEAR) };
  }

  recentActivity() {
    return this.uow.repos.auditLog.listRecent(10);
  }

  auditTrail(filter: { includeSignIns: boolean; limit: number }) {
    return this.uow.repos.auditLog.listTrail(filter);
  }

  async rolePermissions() {
    return this.uow.repos.settings.rolePermissions();
  }

  setAcademicYear(actor: ActorContext, academicYear: string): Promise<{ academicYear: string }> {
    const [from, to] = academicYear.split('-').map(Number);
    if (to !== from! + 1) throw new BusinessRuleError('INVALID_ACADEMIC_YEAR', 'The academic year must span two following years, like 2026-2027.');
    return this.uow.run(async ({ settings, audit }) => {
      const before = await settings.get(ACADEMIC_YEAR);
      await settings.set(ACADEMIC_YEAR, academicYear, actor.userId);
      await audit.append(auditFrom(actor, { action: 'settings.academic_year', entityType: 'setting', entityId: null, before: { academicYear: before }, after: { academicYear } }));
      return { academicYear };
    });
  }
}
