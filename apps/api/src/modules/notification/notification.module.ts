import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { WebhookModule } from '../webhook/webhook.module';
import { NotificationEmailer } from './notification-emailer';
import { NotificationController } from './notification.controller';
import { NotificationRepository } from './notification.repository';
import { NotificationService } from './notification.service';

@Module({
  imports: [MailModule, WebhookModule],
  controllers: [NotificationController],
  providers: [NotificationService, NotificationRepository, NotificationEmailer],
  exports: [NotificationService],
})
export class NotificationModule {}
