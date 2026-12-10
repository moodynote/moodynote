import { Module } from '@nestjs/common';
import { StorageModule } from '../../storage/storage.module';
import { AssetModule } from '../asset/asset.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { AccountClosureService, AccountKeeper } from './account-closure.service';
import { AccountController, AccountExportController } from './account.controller';
import { AccountExportService } from './account-export.service';
import { AccountRepository } from './account.repository';
import { ExportTickets } from './export-tickets';

@Module({
  imports: [AssetModule, StorageModule, WorkspaceModule],
  controllers: [AccountController, AccountExportController],
  providers: [
    AccountRepository,
    AccountExportService,
    AccountClosureService,
    AccountKeeper,
    ExportTickets,
  ],
  exports: [AccountClosureService],
})
export class AccountModule {}
