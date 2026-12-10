import type {
  SmtpSettings,
  SmtpSettingsUpdate,
  SmtpTestResult,
  UserId,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { sealSecret } from '../../common/crypto/secret-box';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import type { SmtpConfig } from '../../database/schema';
import { UserRepository } from '../user/user.repository';
import { MailService } from '../mail/mail.service';
import { InstanceRepository } from './instance.repository';
import { AuditService } from '../audit/audit.service';

const toSettings = (config: SmtpConfig): SmtpSettings => ({
  host: config.host,
  port: config.port,
  secure: config.secure,
  username: config.username,
  hasPassword: config.passwordEncrypted !== null,
  fromAddress: config.fromAddress,
});

@Injectable()
export class SmtpService {
  constructor(
    private readonly instance: InstanceRepository,
    private readonly users: UserRepository,
    private readonly mail: MailService,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<SmtpSettings | null> {
    const config = (await this.instance.getSettings()).smtpConfig;
    return config === null ? null : toSettings(config);
  }

  async set(update: SmtpSettingsUpdate): Promise<SmtpSettings> {
    const before = (await this.instance.getSettings()).smtpConfig;
    const passwordEncrypted =
      update.password === undefined
        ? (before?.passwordEncrypted ?? null)
        : update.password === null || update.password === ''
          ? null
          : sealSecret(this.env.MOODYNOTE_SECRET_KEY, update.password);
    const config: SmtpConfig = {
      host: update.host,
      port: update.port,
      secure: update.secure,
      username: update.username === '' ? null : update.username,
      passwordEncrypted,
      fromAddress: update.fromAddress,
    };
    await this.instance.updateSettings({ smtpConfig: config, emailPostponed: false });
    await this.audit.record('instance.email_changed', {
      targetType: 'instance',
      metadata: { host: config.host, fromAddress: config.fromAddress },
    });
    return toSettings(config);
  }

  async remove(): Promise<void> {
    await this.instance.updateSettings({ smtpConfig: null });
    await this.audit.record('instance.email_removed', { targetType: 'instance' });
  }

  async test(adminId: UserId): Promise<SmtpTestResult> {
    const admin = await this.users.findById(adminId);
    const sender = await this.mail.sender();
    if (admin === null || sender === null) return { sentTo: null, error: 'Email is not set up' };
    try {
      await sender.send({
        to: admin.email,
        subject: `Test email from ${sender.instanceName}`,
        text: `Email from ${sender.instanceName} works.`,
        html: `<p>Email from ${escapeHtml(sender.instanceName)} works.</p>`,
      });
      return { sentTo: admin.email, error: null };
    } catch (error) {
      return { sentTo: null, error: error instanceof Error ? error.message : String(error) };
    }
  }
}

export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (char) => `&#${String(char.charCodeAt(0))};`);
