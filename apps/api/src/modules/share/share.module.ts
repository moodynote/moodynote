import { Module } from '@nestjs/common';
import { AssetModule } from '../asset/asset.module';
import { BoardModule } from '../board/board.module';
import {
  BoardShareController,
  PublicShareController,
  WorkspaceShareController,
} from './share.controller';
import { ShareRepository } from './share.repository';
import { ShareService } from './share.service';

@Module({
  imports: [AssetModule, BoardModule],
  controllers: [BoardShareController, WorkspaceShareController, PublicShareController],
  providers: [ShareService, ShareRepository],
})
export class ShareModule {}
