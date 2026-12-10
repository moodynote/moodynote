import { Module } from '@nestjs/common';
import { BoardModule } from '../board/board.module';
import { NotificationModule } from '../notification/notification.module';
import { WebhookModule } from '../webhook/webhook.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { CommentController } from './comment.controller';
import { CommentMentions } from './comment-mentions';
import { CommentRepository } from './comment.repository';
import { CommentService } from './comment.service';

@Module({
  imports: [BoardModule, NotificationModule, WebhookModule, WorkspaceModule],
  controllers: [CommentController],
  providers: [CommentService, CommentRepository, CommentMentions],
})
export class CommentModule {}
