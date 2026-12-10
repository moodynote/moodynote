import { Module } from '@nestjs/common';
import { StorageModule } from '../../storage/storage.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import {
  AdminTrashController,
  BoardTrashController,
  WorkspaceTrashController,
} from './trash.controller';
import { TrashRepository } from './trash.repository';
import { TrashKeeper, TrashService } from './trash.service';

@Module({
  imports: [StorageModule, WorkspaceModule],
  controllers: [WorkspaceTrashController, BoardTrashController, AdminTrashController],
  providers: [TrashRepository, TrashService, TrashKeeper],
  exports: [TrashService],
})
export class TrashModule {}
