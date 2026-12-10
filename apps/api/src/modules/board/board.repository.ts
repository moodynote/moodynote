import type { BoardId, ProjectedElementRow, UserId, WorkspaceId } from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNotNull, isNull, notInArray, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import {
  boardDocuments,
  boardElements,
  boards,
  type BoardDocumentRow,
  type BoardRow,
} from '../../database/schema';

export type BoardTitle = { id: BoardId; title: string };

export type SubtreeSize = { boardCount: number; elementCount: number };

export type CardRow = Pick<
  typeof boardElements.$inferSelect,
  | 'id'
  | 'type'
  | 'parentElementId'
  | 'x'
  | 'y'
  | 'width'
  | 'height'
  | 'rotation'
  | 'zIndex'
  | 'locked'
  | 'linkedBoardId'
  | 'tags'
  | 'data'
  | 'content'
  | 'searchText'
  | 'updatedAt'
>;

@Injectable()
export class BoardRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async create(
    id: BoardId,
    workspaceId: WorkspaceId,
    parentBoardId: BoardId | null,
    title: string,
    state: Uint8Array,
    stateVector: Uint8Array,
  ): Promise<BoardRow> {
    return this.db.transaction(async (tx) => {
      const [board] = await tx
        .insert(boards)
        .values({ id, workspaceId, parentBoardId, title })
        .returning();

      if (!board) throw new Error('Insert into boards returned no row');

      await tx.insert(boardDocuments).values({ boardId: id, state, stateVector });

      return board;
    });
  }

  async findById(id: BoardId): Promise<BoardRow | null> {
    const [row] = await this.db
      .select()
      .from(boards)
      .where(and(eq(boards.id, id), isNull(boards.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  async findTrashed(workspaceId: WorkspaceId, id: BoardId): Promise<BoardRow | null> {
    const [row] = await this.db
      .select()
      .from(boards)
      .where(
        and(eq(boards.id, id), eq(boards.workspaceId, workspaceId), isNotNull(boards.deletedAt)),
      )
      .limit(1);
    return row ?? null;
  }

  async listByWorkspace(workspaceId: WorkspaceId): Promise<BoardRow[]> {
    return this.db
      .select()
      .from(boards)
      .where(and(eq(boards.workspaceId, workspaceId), isNull(boards.deletedAt)))
      .orderBy(boards.title);
  }

  async update(
    id: BoardId,
    patch: { title?: string; icon?: string | null; iconColor?: string | null; tags?: string[] },
  ): Promise<BoardRow | null> {
    const [row] = await this.db
      .update(boards)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(boards.id, id), isNull(boards.deletedAt)))
      .returning();
    return row ?? null;
  }

  async bumpThumbnail(id: BoardId): Promise<BoardRow | null> {
    const [row] = await this.db
      .update(boards)
      .set({ thumbnailVersion: sql`coalesce(${boards.thumbnailVersion}, 0) + 1` })
      .where(and(eq(boards.id, id), isNull(boards.deletedAt)))
      .returning();
    return row ?? null;
  }

  async clearThumbnail(id: BoardId): Promise<BoardRow | null> {
    const [row] = await this.db
      .update(boards)
      .set({ thumbnailVersion: null })
      .where(and(eq(boards.id, id), isNull(boards.deletedAt)))
      .returning();
    return row ?? null;
  }

  async findAncestry(id: BoardId): Promise<BoardTitle[]> {
    const rows = await this.db.execute<{ id: string; title: string; depth: number }>(sql`
      with recursive ancestry as (
        select id, title, parent_board_id, 0 as depth
        from ${boards} where id = ${id} and deleted_at is null
        union all
        select b.id, b.title, b.parent_board_id, a.depth + 1
        from ${boards} b
        join ancestry a on b.id = a.parent_board_id
        where b.deleted_at is null
      )
      select id, title, depth from ancestry order by depth desc
    `);

    return [...rows].map((row) => ({ id: row.id as BoardId, title: row.title }));
  }

  private async subtreeIds(id: BoardId): Promise<BoardId[]> {
    const rows = await this.db.execute<{ id: string }>(sql`
      with recursive subtree as (
        select id from ${boards} where id = ${id}
        union all
        select b.id from ${boards} b join subtree s on b.parent_board_id = s.id
      )
      select id from subtree
    `);

    return [...rows].map((row) => row.id as BoardId);
  }

  async measureSubtree(id: BoardId): Promise<SubtreeSize> {
    const [row] = await this.db.execute<{ board_count: number; element_count: number }>(sql`
      with recursive subtree as (
        select id from ${boards} where id = ${id} and deleted_at is null
        union all
        select b.id from ${boards} b
        join subtree s on b.parent_board_id = s.id
        where b.deleted_at is null
      )
      select
        (select count(*)::int from subtree) as board_count,
        (select count(*)::int from ${boardElements}
          where board_id in (select id from subtree) and deleted_at is null) as element_count
    `);

    return { boardCount: row?.board_count ?? 0, elementCount: row?.element_count ?? 0 };
  }

  async softDeleteSubtree(id: BoardId, deletedBy: UserId | null): Promise<void> {
    const subtreeBoardIds = await this.subtreeIds(id);
    if (subtreeBoardIds.length === 0) return;

    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx
        .update(boards)
        .set({ deletedAt: now, deletedBy })
        .where(and(inArray(boards.id, subtreeBoardIds), isNull(boards.deletedAt)));

      await tx
        .update(boardElements)
        .set({ deletedAt: now })
        .where(
          and(inArray(boardElements.boardId, subtreeBoardIds), isNull(boardElements.deletedAt)),
        );
    });
  }

  cards(boardId: BoardId): Promise<CardRow[]> {
    return this.db
      .select({
        id: boardElements.id,
        type: boardElements.type,
        parentElementId: boardElements.parentElementId,
        x: boardElements.x,
        y: boardElements.y,
        width: boardElements.width,
        height: boardElements.height,
        rotation: boardElements.rotation,
        zIndex: boardElements.zIndex,
        locked: boardElements.locked,
        linkedBoardId: boardElements.linkedBoardId,
        tags: boardElements.tags,
        data: boardElements.data,
        content: boardElements.content,
        searchText: boardElements.searchText,
        updatedAt: boardElements.updatedAt,
      })
      .from(boardElements)
      .where(and(eq(boardElements.boardId, boardId), isNull(boardElements.deletedAt)))
      .orderBy(asc(boardElements.zIndex), asc(boardElements.id));
  }

  async findDocument(boardId: BoardId): Promise<BoardDocumentRow | null> {
    const [row] = await this.db
      .select()
      .from(boardDocuments)
      .where(eq(boardDocuments.boardId, boardId))
      .limit(1);
    return row ?? null;
  }

  async saveDocument(boardId: BoardId, state: Uint8Array, stateVector: Uint8Array): Promise<void> {
    await this.db
      .update(boardDocuments)
      .set({ state, stateVector, updatedAt: new Date() })
      .where(eq(boardDocuments.boardId, boardId));
  }

  async replaceProjection(boardId: BoardId, elements: ProjectedElementRow[]): Promise<void> {
    const now = new Date();
    const linkedBoardIds = elements.flatMap((element) =>
      element.type === 'container' ? [element.data.linkedBoardId] : [],
    );

    await this.db.transaction(async (tx) => {
      // Locked as the foreign key locks them, so a found board is not purged before the insert.
      const existingBoardIds = new Set(
        linkedBoardIds.length === 0
          ? []
          : (
              await tx
                .select({ id: boards.id })
                .from(boards)
                .where(inArray(boards.id, linkedBoardIds))
                .for('key share')
            ).map((row) => row.id),
      );

      if (elements.length > 0) {
        await tx
          .insert(boardElements)
          .values(
            elements.map((element) => ({
              id: element.id,
              boardId,
              parentElementId: element.parentElementId,
              type: element.type,
              x: element.x,
              y: element.y,
              width: element.width,
              height: element.height,
              rotation: element.rotation,
              zIndex: element.zIndex,
              locked: element.locked,
              // Null for a board deleted for good, which the foreign key would reject.
              linkedBoardId:
                element.type === 'container' && existingBoardIds.has(element.data.linkedBoardId)
                  ? element.data.linkedBoardId
                  : null,
              data: element.data,
              content: element.content,
              searchText: element.searchText,
              tags: element.tags,
              updatedAt: now,
              deletedAt: null,
            })),
          )
          .onConflictDoUpdate({
            target: boardElements.id,
            set: {
              parentElementId: sql`excluded.parent_element_id`,
              type: sql`excluded.type`,
              x: sql`excluded.x`,
              y: sql`excluded.y`,
              width: sql`excluded.width`,
              height: sql`excluded.height`,
              rotation: sql`excluded.rotation`,
              zIndex: sql`excluded.z_index`,
              locked: sql`excluded.locked`,
              linkedBoardId: sql`excluded.linked_board_id`,
              data: sql`excluded.data`,
              content: sql`excluded.content`,
              searchText: sql`excluded.search_text`,
              tags: sql`excluded.tags`,
              updatedAt: now,
              deletedAt: null,
            },
          });
      }

      const presentElementIds = elements.map((element) => element.id);
      await tx
        .update(boardElements)
        .set({ deletedAt: now })
        .where(
          and(
            eq(boardElements.boardId, boardId),
            isNull(boardElements.deletedAt),
            ...(presentElementIds.length > 0
              ? [notInArray(boardElements.id, presentElementIds)]
              : []),
          ),
        );

      await tx
        .update(boardDocuments)
        .set({ projectedAt: now })
        .where(eq(boardDocuments.boardId, boardId));
    });
  }

  async listElements(boardId: BoardId) {
    return this.db
      .select()
      .from(boardElements)
      .where(and(eq(boardElements.boardId, boardId), isNull(boardElements.deletedAt)))
      .orderBy(boardElements.zIndex);
  }
}
