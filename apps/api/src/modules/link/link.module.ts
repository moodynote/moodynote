import { Module } from '@nestjs/common';
import { AssetModule } from '../asset/asset.module';
import { LinkController } from './link.controller';
import { LinkService } from './link.service';

@Module({
  imports: [AssetModule],
  controllers: [LinkController],
  providers: [LinkService],
})
export class LinkModule {}
