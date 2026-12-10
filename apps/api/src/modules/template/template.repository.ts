import type { WorkspaceId } from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import { assets, boardTemplates, type BoardTemplateRow } from '../../database/schema';

export type TemplateEntry = Omit<BoardTemplateRow, 'state' | 'assetIds' | 'createdBy'>;

const ENTRY_COLUMNS = {
  id: boardTemplates.id,
  workspaceId: boardTemplates.workspaceId,
  name: boardTemplates.name,
  kind: boardTemplates.kind,
  createdAt: boardTemplates.createdAt,
};

@Injectable()
export class TemplateRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  list(workspaceId: WorkspaceId): Promise<TemplateEntry[]> {
    return this.db
      .select(ENTRY_COLUMNS)
      .from(boardTemplates)
      .where(eq(boardTemplates.workspaceId, workspaceId))
      .orderBy(asc(boardTemplates.name), asc(boardTemplates.id));
  }

  async find(workspaceId: WorkspaceId, id: string): Promise<BoardTemplateRow | null> {
    const [row] = await this.db
      .select()
      .from(boardTemplates)
      .where(and(eq(boardTemplates.id, id), eq(boardTemplates.workspaceId, workspaceId)));
    return row ?? null;
  }

  async insert(row: typeof boardTemplates.$inferInsert): Promise<TemplateEntry> {
    const [inserted] = await this.db.insert(boardTemplates).values(row).returning(ENTRY_COLUMNS);
    if (inserted === undefined) throw new Error('Insert into board_templates returned no row');
    return inserted;
  }

  async rename(workspaceId: WorkspaceId, id: string, name: string): Promise<TemplateEntry | null> {
    const [row] = await this.db
      .update(boardTemplates)
      .set({ name })
      .where(and(eq(boardTemplates.id, id), eq(boardTemplates.workspaceId, workspaceId)))
      .returning(ENTRY_COLUMNS);
    return row ?? null;
  }

  async remove(workspaceId: WorkspaceId, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(boardTemplates)
      .where(and(eq(boardTemplates.id, id), eq(boardTemplates.workspaceId, workspaceId)))
      .returning({ id: boardTemplates.id });
    return rows.length > 0;
  }

  async filterWorkspaceAssetIds(
    workspaceId: WorkspaceId,
    ids: readonly string[],
  ): Promise<string[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select({ id: assets.id })
      .from(assets)
      .where(and(eq(assets.workspaceId, workspaceId), inArray(assets.id, [...ids])));
    return rows.map((row) => row.id);
  }
}
