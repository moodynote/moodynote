import { newOrganizationId, type OrganizationId, type SetupStep } from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import { instanceSettings, organizations, type InstanceSettingsRow } from '../../database/schema';

const SETTINGS_ROW_ID = 1;

@Injectable()
export class InstanceRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async getSettings(): Promise<InstanceSettingsRow> {
    const existing = await this.readSettings();
    if (existing) return existing;

    await this.db.insert(instanceSettings).values({ id: SETTINGS_ROW_ID }).onConflictDoNothing();

    const created = await this.readSettings();
    if (!created) throw new Error('Failed to create the instance_settings row');
    return created;
  }

  async updateSettings(patch: Partial<InstanceSettingsRow>): Promise<InstanceSettingsRow> {
    await this.getSettings();
    const [row] = await this.db
      .update(instanceSettings)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(instanceSettings.id, SETTINGS_ROW_ID))
      .returning();

    if (!row) throw new Error('Update of instance_settings returned no row');
    return row;
  }

  async advanceSetup(from: SetupStep, to: SetupStep | null): Promise<boolean> {
    const moved = await this.db
      .update(instanceSettings)
      .set({ setupStep: to, updatedAt: new Date() })
      .where(and(eq(instanceSettings.id, SETTINGS_ROW_ID), eq(instanceSettings.setupStep, from)))
      .returning({ id: instanceSettings.id });
    return moved.length > 0;
  }

  // The table holds one row at most, so concurrent first calls settle on the same one.
  async ensureOrganizationId(): Promise<OrganizationId> {
    const existing = await this.readOrganizationId();
    if (existing) return existing;

    await this.db.insert(organizations).values({ id: newOrganizationId() }).onConflictDoNothing();

    const created = await this.readOrganizationId();
    if (!created) throw new Error('Failed to create the organization');
    return created;
  }

  private async readOrganizationId(): Promise<OrganizationId | null> {
    const [row] = await this.db.select({ id: organizations.id }).from(organizations).limit(1);
    return (row?.id as OrganizationId | undefined) ?? null;
  }

  private async readSettings(): Promise<InstanceSettingsRow | null> {
    const [row] = await this.db
      .select()
      .from(instanceSettings)
      .where(eq(instanceSettings.id, SETTINGS_ROW_ID))
      .limit(1);
    return row ?? null;
  }
}
