import type { RoleName } from '../../core/permissions.js';
import type { DbClient } from '../../lib/prisma.js';

export interface SettingsRepository {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, by: string): Promise<void>;
  /** What each role is allowed to do, as the server enforces it. */
  rolePermissions(): Promise<Array<{ role: RoleName; permission: string }>>;
}

export class PrismaSettingsRepository implements SettingsRepository {
  constructor(private readonly db: DbClient) {}

  async get(key: string): Promise<string | null> {
    return (await this.db.appSetting.findUnique({ where: { key } }))?.value || null;
  }

  rolePermissions() {
    return this.db.rolePermission.findMany({ orderBy: [{ role: 'asc' }, { permission: 'asc' }] });
  }

  async set(key: string, value: string, by: string): Promise<void> {
    await this.db.appSetting.upsert({ where: { key }, create: { key, value, updatedBy: by }, update: { value, updatedBy: by, updatedAt: new Date() } });
  }
}
