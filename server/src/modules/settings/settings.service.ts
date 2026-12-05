import type { ActorContext } from '../../core/context.js';
import { BusinessRuleError } from '../../core/errors.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { auditFrom, type AuditReadRepository, type AuditRepository } from '../audit/audit.repository.js';
import type { SettingsRepository } from './settings.repository.js';

type Repos = { settings: SettingsRepository; audit: AuditRepository; auditLog: AuditReadRepository };
const ACADEMIC_YEAR = 'academic_year';
const PROFILE = 'academy_profile';
const PALETTE = 'brand_palette';

export interface AcademyProfile {
  name: string;
  tagline: string;
  phone: string;
  email: string;
  website: string;
}

export interface BrandColors {
  warmCream: string;
  spartanOrange: string;
  navyBlue: string;
  pureWhite: string;
}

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

  async academyProfile(): Promise<AcademyProfile | null> {
    const saved = await this.uow.repos.settings.get(PROFILE);
    return saved ? (JSON.parse(saved) as AcademyProfile) : null;
  }

  async brandPalette(): Promise<BrandColors | null> {
    const saved = await this.uow.repos.settings.get(PALETTE);
    return saved ? (JSON.parse(saved) as BrandColors) : null;
  }

  setAcademyProfile(actor: ActorContext, profile: AcademyProfile): Promise<void> {
    return this.saveJson(actor, PROFILE, 'settings.academy_profile', profile);
  }

  /** `null` goes back to the official colours. */
  setBrandPalette(actor: ActorContext, colors: BrandColors | null, note?: string): Promise<void> {
    return this.saveJson(actor, PALETTE, 'settings.brand_palette', colors, note);
  }

  private saveJson(actor: ActorContext, key: string, action: string, value: object | null, reason?: string): Promise<void> {
    return this.uow.run(async ({ settings, audit }) => {
      const before = await settings.get(key);
      await settings.set(key, value ? JSON.stringify(value) : '', actor.userId);
      await audit.append(auditFrom(actor, { action, entityType: 'setting', entityId: null, before: before ? JSON.parse(before) : null, after: value, reason: reason || null }));
    });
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
