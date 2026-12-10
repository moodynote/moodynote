import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { InstanceController } from './instance.controller';
import { InstanceService } from './instance.service';
import { OidcSettingsService } from './oidc-settings.service';
import { SmtpService } from './smtp.service';

// InstanceRepository is provided by the global AuthModule.
@Module({
  imports: [MailModule],
  controllers: [InstanceController],
  providers: [InstanceService, SmtpService, OidcSettingsService],
  exports: [InstanceService],
})
export class InstanceModule {}
