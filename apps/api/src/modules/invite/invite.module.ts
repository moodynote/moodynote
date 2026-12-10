import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { InviteController } from './invite.controller';
import { InviteService } from './invite.service';

// InviteRepository comes from the global AuthModule.
@Module({
  imports: [MailModule],
  controllers: [InviteController],
  providers: [InviteService],
})
export class InviteModule {}
