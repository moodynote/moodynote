import { Module } from '@nestjs/common';
import { MAIL_TRANSPORT, MailService, smtpTransport } from './mail.service';

@Module({
  providers: [MailService, { provide: MAIL_TRANSPORT, useValue: smtpTransport }],
  exports: [MailService],
})
export class MailModule {}
