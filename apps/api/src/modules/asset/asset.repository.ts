import type { AssetId, WorkspaceId } from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import { assets, type AssetRow } from '../../database/schema';

@Injectable()
export class AssetRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async findById(id: AssetId): Promise<AssetRow | null> {
    const [row] = await this.db.select().from(assets).where(eq(assets.id, id)).limit(1);
    return row ?? null;
  }

  async findByHash(workspaceId: WorkspaceId, sha256: string): Promise<AssetRow | null> {
    const [row] = await this.db
      .select()
      .from(assets)
      .where(and(eq(assets.workspaceId, workspaceId), eq(assets.sha256, sha256)))
      .limit(1);

    return row ?? null;
  }

  // When two uploads of the same file race, the loser reads back the row the winner wrote.
  async insert(row: typeof assets.$inferInsert): Promise<AssetRow> {
    const [inserted] = await this.db.insert(assets).values(row).onConflictDoNothing().returning();
    if (inserted !== undefined) return inserted;

    const existing = await this.findByHash(row.workspaceId as WorkspaceId, row.sha256);
    if (existing === null) throw new Error('Asset insert conflicted with a row that is not there');
    return existing;
  }
}
