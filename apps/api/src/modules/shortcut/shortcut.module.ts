import { Module } from '@nestjs/common';
import { WorkspaceModule } from '../workspace/workspace.module';
import { ShortcutController } from './shortcut.controller';
import { ShortcutRepository } from './shortcut.repository';
import { ShortcutService } from './shortcut.service';

@Module({
  imports: [WorkspaceModule],
  controllers: [ShortcutController],
  providers: [ShortcutService, ShortcutRepository],
})
export class ShortcutModule {}
