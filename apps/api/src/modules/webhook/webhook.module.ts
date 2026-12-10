import { Module } from '@nestjs/common';
import { WebhookCourier } from './webhook-courier';
import { WebhookController } from './webhook.controller';
import { WebhookRepository } from './webhook.repository';
import { WebhookService } from './webhook.service';

@Module({
  controllers: [WebhookController],
  providers: [WebhookService, WebhookRepository, WebhookCourier],
  exports: [WebhookService, WebhookCourier],
})
export class WebhookModule {}
