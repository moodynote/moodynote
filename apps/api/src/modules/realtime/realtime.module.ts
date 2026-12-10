import { Global, Module } from '@nestjs/common';
import { RealtimeNotifier } from './realtime-notifier';

@Global()
@Module({
  providers: [RealtimeNotifier],
  exports: [RealtimeNotifier],
})
export class RealtimeModule {}
