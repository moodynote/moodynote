import { Module } from '@nestjs/common';
import { StorageModule } from '../../storage/storage.module';
import { BoardModule } from '../board/board.module';
import { AssetController } from './asset.controller';
import { AssetRepository } from './asset.repository';
import { AssetService } from './asset.service';
import { AvatarService } from './avatar.service';
import { VideoService } from './video.service';

@Module({
  imports: [StorageModule, BoardModule],
  controllers: [AssetController],
  providers: [AssetService, AssetRepository, AvatarService, VideoService],
  exports: [AssetService, AvatarService, VideoService],
})
export class AssetModule {}
