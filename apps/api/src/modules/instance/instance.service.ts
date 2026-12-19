import type {
  InstanceSettings,
  InstanceSettingsUpdate,
  SetupAccess,
  SetupEmail,
} from '@moodynote/shared-types';
import { Injectable } from '@nestjs/common';
import {
  OidcNotConfiguredError,
  SetupStepMismatchError,
  SmtpNotConfiguredError,
} from '../../common/errors/app-error';
import type { InstanceSettingsRow } from '../../database/schema';
import { imageLimitOf } from './image-limit';
import { InstanceRepository } from './instance.repository';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class InstanceService {
  constructor(
    private readonly instance: InstanceRepository,
    private readonly audit: AuditService,
  ) {}

  async getSettings(): Promise<InstanceSettings> {
    return toInstanceSettings(await this.instance.getSettings());
  }

  async updateSettings(patch: InstanceSettingsUpdate): Promise<InstanceSettings> {
    const updated = toInstanceSettings(await this.instance.updateSettings(patch));
    await this.audit.record('instance.settings_changed', {
      targetType: 'instance',
      metadata: { changed: Object.keys(patch).sort().join(', ') },
    });
    return updated;
  }

  async setupAccess({ registrationEnabled, oidcEnabled }: SetupAccess): Promise<InstanceSettings> {
    const settings = await this.instance.getSettings();
    // The email step has a way back to this one.
    if (settings.setupStep !== 'access' && settings.setupStep !== 'email') {
      throw new SetupStepMismatchError('access', settings.setupStep);
    }
    if (oidcEnabled && settings.oidcConfig === null) throw new OidcNotConfiguredError();

    const row = await this.instance.updateSettings({
      registrationEnabled,
      oidcEnabled,
      setupStep: 'email',
    });
    await this.audit.record('instance.settings_changed', {
      targetType: 'instance',
      metadata: { changed: 'oidcEnabled, registrationEnabled', via: 'setup' },
    });
    return toInstanceSettings(row);
  }

  async setupEmail({ postponed }: SetupEmail): Promise<InstanceSettings> {
    const settings = await this.instance.getSettings();
    if (settings.setupStep !== 'email') {
      throw new SetupStepMismatchError('email', settings.setupStep);
    }
    if (!postponed && settings.smtpConfig === null) throw new SmtpNotConfiguredError();

    return toInstanceSettings(
      await this.instance.updateSettings({ emailPostponed: postponed, setupStep: 'workspace' }),
    );
  }
}

// The OIDC and SMTP configs hold encrypted secrets, so only flags and names leave here.
const toInstanceSettings = (row: InstanceSettingsRow): InstanceSettings => ({
  instanceName: row.instanceName,
  registrationEnabled: row.registrationEnabled,
  oidcEnabled: row.oidcEnabled,
  oidcProviderName: row.oidcConfig?.providerName ?? null,
  smtpConfigured: row.smtpConfig !== null,
  uploadLimits: { ...row.uploadLimits, imageBytes: imageLimitOf(row) },
  retentionGracePeriodDays: row.retentionGracePeriodDays,
  history: row.history,
  auditRetentionDays: row.auditRetentionDays,
  telemetryEnabled: row.telemetryEnabled,
  setupStep: row.setupStep ?? null,
  emailPostponed: row.emailPostponed,
  updatedAt: row.updatedAt.toISOString(),
});
