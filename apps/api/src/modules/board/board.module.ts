import { Module } from '@nestjs/common';
import { StorageModule } from '../../storage/storage.module';
import { NotificationModule } from '../notification/notification.module';
import { TemplateModule } from '../template/template.module';
import { BoardInternalController } from './board-internal.controller';
import { BoardController } from './board.controller';
import { BoardThumbnailService } from './board-thumbnail.service';
import { BoardRepository } from './board.repository';
import { BoardService } from './board.service';

@Module({
  imports: [NotificationModule, StorageModule, TemplateModule],
  controllers: [BoardController, BoardInternalController],
  providers: [BoardService, BoardRepository, BoardThumbnailService],
  exports: [BoardService, BoardRepository, BoardThumbnailService],
})
export class BoardModule {}
