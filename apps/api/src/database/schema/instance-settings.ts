import {
  DEFAULT_HISTORY_SETTINGS,
  SETUP_STEPS,
  type HistorySettings,
  type SetupStep,
  type UploadLimits,
} from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import { boolean, check, integer, jsonb, pgTable, smallint, text } from 'drizzle-orm/pg-core';
import { inList, updatedAt } from './columns';

export type OidcConfig = {
  issuerUrl: string;
  clientId: string;
  clientSecretEncrypted: string;
  providerName: string;
};

export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  username: string | null;
  passwordEncrypted: string | null;
  fromAddress: string;
};

export const DEFAULT_UPLOAD_LIMITS: UploadLimits = {
  imageBytes: 20 * 1024 * 1024,
  videoBytes: 1024 * 1024 * 1024,
  fileBytes: 50 * 1024 * 1024,
  workspaceQuotaBytes: null,
};

export const instanceSettings = pgTable(
  'instance_settings',
  {
    id: smallint('id').primaryKey().default(1),
    instanceName: text('instance_name').notNull().default('Moodynote'),
    registrationEnabled: boolean('registration_enabled').notNull().default(false),
    oidcEnabled: boolean('oidc_enabled').notNull().default(false),
    oidcConfig: jsonb('oidc_config').$type<OidcConfig | null>(),
    smtpConfig: jsonb('smtp_config').$type<SmtpConfig | null>(),
    uploadLimits: jsonb('upload_limits')
      .$type<UploadLimits>()
      .notNull()
      .default(DEFAULT_UPLOAD_LIMITS),
    retentionGracePeriodDays: integer('retention_grace_period_days').notNull().default(30),
    auditRetentionDays: integer('audit_retention_days').notNull().default(90),
    history: jsonb('history_settings')
      .$type<HistorySettings>()
      .notNull()
      .default(DEFAULT_HISTORY_SETTINGS),
    autoMigrateEnabled: boolean('auto_migrate_enabled').notNull().default(true),
    telemetryEnabled: boolean('telemetry_enabled').notNull().default(false),
    setupStep: text('setup_step').$type<SetupStep>(),
    emailPostponed: boolean('email_postponed').notNull().default(false),
    updatedAt: updatedAt(),
  },
  (table) => [
    check('instance_settings_singleton_check', sql`${table.id} = 1`),
    check(
      'instance_settings_retention_check',
      sql`${table.retentionGracePeriodDays} between 1 and 365`,
    ),
    check(
      'instance_settings_audit_retention_check',
      sql`${table.auditRetentionDays} between 30 and 365`,
    ),
    check(
      'instance_settings_setup_step_check',
      sql`${table.setupStep} in (${inList(SETUP_STEPS)})`,
    ),
  ],
);

export type InstanceSettingsRow = typeof instanceSettings.$inferSelect;
