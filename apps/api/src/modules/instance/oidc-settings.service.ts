import {
  type OidcCheck,
  type OidcSettings,
  type OidcSettingsResponse,
  type OidcSettingsUpdate,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { ZodError } from 'zod';
import { sealSecret } from '../../common/crypto/secret-box';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import type { OidcConfig } from '../../database/schema';
import { AuditService } from '../audit/audit.service';
import { OidcService } from '../auth/oidc/oidc.service';
import { InstanceRepository } from './instance.repository';

const toSettings = (enabled: boolean, config: OidcConfig): OidcSettings => ({
  enabled,
  providerName: config.providerName,
  issuerUrl: config.issuerUrl,
  clientId: config.clientId,
  hasClientSecret: config.clientSecretEncrypted !== '',
});

@Injectable()
export class OidcSettingsService {
  constructor(
    private readonly instance: InstanceRepository,
    private readonly oidc: OidcService,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<OidcSettingsResponse> {
    const settings = await this.instance.getSettings();
    return {
      settings:
        settings.oidcConfig === null ? null : toSettings(settings.oidcEnabled, settings.oidcConfig),
      redirectUrl: this.oidc.redirectUrl(),
    };
  }

  async set(update: OidcSettingsUpdate): Promise<OidcSettingsResponse> {
    const before = (await this.instance.getSettings()).oidcConfig;
    const kept = before?.clientSecretEncrypted ?? '';
    if (update.clientSecret === undefined && kept === '') {
      throw new ZodError([
        {
          code: 'invalid_type',
          expected: 'string',
          path: ['clientSecret'],
          message: 'Required the first time',
          input: undefined,
        },
      ]);
    }
    const config: OidcConfig = {
      providerName: update.providerName,
      issuerUrl: update.issuerUrl,
      clientId: update.clientId,
      clientSecretEncrypted:
        update.clientSecret === undefined
          ? kept
          : sealSecret(this.env.MOODYNOTE_SECRET_KEY, update.clientSecret),
    };
    await this.instance.updateSettings({ oidcEnabled: update.enabled, oidcConfig: config });
    await this.audit.record('instance.oidc_changed', {
      targetType: 'instance',
      metadata: {
        issuer: new URL(config.issuerUrl).host,
        enabled: update.enabled,
      },
    });
    return { settings: toSettings(update.enabled, config), redirectUrl: this.oidc.redirectUrl() };
  }

  async remove(): Promise<void> {
    await this.instance.updateSettings({ oidcEnabled: false, oidcConfig: null });
    await this.audit.record('instance.oidc_removed', { targetType: 'instance' });
  }

  async check(issuerUrl: string): Promise<OidcCheck> {
    try {
      const discovery = await this.oidc.fetchDiscovery(issuerUrl);
      return {
        found: true,
        detail: `Found ${discovery.issuer}`,
      };
    } catch (error) {
      return { found: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }
}
