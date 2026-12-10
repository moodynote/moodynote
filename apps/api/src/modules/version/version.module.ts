import { Module } from '@nestjs/common';
import { WebhookModule } from '../webhook/webhook.module';
import { VersionController } from './version.controller';
import { VersionRepository } from './version.repository';
import { VersionKeeper, VersionService } from './version.service';

@Module({
  imports: [WebhookModule],
  controllers: [VersionController],
  providers: [VersionService, VersionKeeper, VersionRepository],
})
export class VersionModule {}
