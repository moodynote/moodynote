import { Inject, Injectable } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { openSecret } from '../../common/crypto/secret-box';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import type { SmtpConfig } from '../../database/schema';
import { InstanceRepository } from '../instance/instance.repository';

export type MailMessage = { to: string; subject: string; text: string; html: string };

export type MailTransport = { sendMail: (message: Record<string, unknown>) => Promise<unknown> };

export const MAIL_TRANSPORT = Symbol('MAIL_TRANSPORT');
export type MailTransportFactory = (config: SmtpConfig, password: string | null) => MailTransport;

export const smtpTransport: MailTransportFactory = (config, password) =>
  createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.username === null ? undefined : { user: config.username, pass: password ?? '' },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

export type Sender = { instanceName: string; send: (message: MailMessage) => Promise<void> };

@Injectable()
export class MailService {
  constructor(
    private readonly instance: InstanceRepository,
    @Inject(ENV) private readonly env: Env,
    @Inject(MAIL_TRANSPORT) private readonly transportOf: MailTransportFactory,
  ) {}

  async sender(): Promise<Sender | null> {
    const settings = await this.instance.getSettings();
    const config = settings.smtpConfig;
    if (config === null) return null;
    const password =
      config.passwordEncrypted === null
        ? null
        : openSecret(this.env.MOODYNOTE_SECRET_KEY, config.passwordEncrypted);
    const transport = this.transportOf(config, password);
    const from = `"${settings.instanceName.replace(/"/g, '')}" <${config.fromAddress}>`;
    return {
      instanceName: settings.instanceName,
      send: async (message) => {
        await transport.sendMail({ from, ...message });
      },
    };
  }
}
