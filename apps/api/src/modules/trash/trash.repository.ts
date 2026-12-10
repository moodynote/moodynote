import {
  ASSET_FIELDS,
  type AssetMetadata,
  type BoardId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DATABASE, type Database, type Executor } from '../../database/database.module';
import { findAncestorBoards, type AncestorBoardRow } from '../board/board-path';

// postgres.js fails a raw template given a JavaScript date: only a typed column converts one.
const asTimestamptz = (moment: Date) => sql`${moment.toISOString()}::timestamptz`;

export type StoredFile = { storageKey: string; metadata: AssetMetadata };

export type PurgedBoard = { id: string; hasPictures: boolean };

type DeletedBy = { deletedById: string | null; deletedByName: string | null };

type TrashedBoardRow = DeletedBy & {
  id: string;
  title: string;
  icon: string | null;
  iconColor: string | null;
  parentBoardId: string | null;
  thumbnailVersion: number | null;
  deletedAt: Date;
  boardCount: number;
};

type TrashedWorkspaceRow = DeletedBy & {
  id: string;
  name: string;
  deletedAt: Date;
  boardCount: number;
};

export type TrashedCardRow = {
  id: string;
  type: string;
  parentElementId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  locked: boolean;
  tags: string[] | null;
  data: Record<string, unknown>;
  content: unknown;
  label: string | null;
  linkedBoardId: string | null;
  deletedAt: Date;
};

const DELETE_ORPHANED_MENTIONS = sql`
  delete from mentions m
  where (m.source_type = 'comment'
      and not exists (select 1 from comments c where c.id = m.source_id))
    or (m.source_type = 'note'
      and not exists (select 1 from board_elements e where e.id = m.source_id))`;

@Injectable()
export class TrashRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async trashedBoards(workspaceId: WorkspaceId): Promise<TrashedBoardRow[]> {
    return this.db.execute<TrashedBoardRow>(sql`
      with recursive tree as (
        select b.id as root, b.id, b.deleted_at
        from boards b
        where b.workspace_id = ${workspaceId} and b.deleted_at is not null
          and not exists (
            select 1 from boards p where p.id = b.parent_board_id and p.deleted_at = b.deleted_at
          )
        union all
        select t.root, c.id, c.deleted_at
        from tree t join boards c on c.parent_board_id = t.id and c.deleted_at = t.deleted_at
      )
      select b.id, b.title, b.icon, b.icon_color as "iconColor",
        b.parent_board_id as "parentBoardId", b.thumbnail_version as "thumbnailVersion",
        b.deleted_by as "deletedById",
        (select u.display_name from users u where u.id = b.deleted_by) as "deletedByName",
        b.deleted_at as "deletedAt", count(*)::int as "boardCount"
      from tree t join boards b on b.id = t.root
      group by b.id
      order by b.deleted_at desc, b.id`);
  }

  findAncestorBoards(
    parentIds: readonly (string | null)[],
  ): Promise<Map<string, AncestorBoardRow>> {
    return findAncestorBoards(this.db, parentIds);
  }

  async restoreBoard(
    workspaceId: WorkspaceId,
    boardId: BoardId,
  ): Promise<{ moved: boolean } | null> {
    return this.db.transaction(async (tx) => {
      const [board] = await tx.execute<{ deletedAt: Date; parentLive: boolean }>(sql`
        select b.deleted_at as "deletedAt",
          exists (select 1 from boards p where p.id = b.parent_board_id and p.deleted_at is null)
            as "parentLive"
        from boards b
        where b.id = ${boardId} and b.workspace_id = ${workspaceId} and b.deleted_at is not null`);
      if (board === undefined) return null;

      const group = await this.deletedTogether(tx, boardId);
      if (!board.parentLive) {
        await tx.execute(sql`
          update boards set parent_board_id = (
            select id from boards
            where workspace_id = ${workspaceId} and parent_board_id is null and deleted_at is null
          )
          where id = ${boardId}`);
      }
      // Compared in SQL because a JavaScript date drops the microseconds.
      // Cards first: the board update clears the moment they are matched on.
      const moment = sql`(select deleted_at from boards where id = ${boardId})`;
      await tx.execute(sql`
        update board_elements set deleted_at = null
        where board_id in ${group} and deleted_at = ${moment}`);
      await tx.execute(sql`
        update boards set deleted_at = null, deleted_by = null
        where id in ${group} and deleted_at = ${moment}`);
      return { moved: !board.parentLive };
    });
  }

  async purgeBoard(
    workspaceId: WorkspaceId,
    boardId: BoardId,
  ): Promise<{ title: string; boards: PurgedBoard[] } | null> {
    return this.db.transaction(async (tx) => {
      const subtree = await tx.execute<PurgedBoard & { title: string }>(sql`
        with recursive tree as (
          select id from boards
          where id = ${boardId} and workspace_id = ${workspaceId} and deleted_at is not null
          union all
          select c.id from tree t join boards c on c.parent_board_id = t.id
        )
        select b.id, b.title, (b.thumbnail_version is not null) as "hasPictures"
        from tree t join boards b on b.id = t.id`);
      const board = subtree.find((each) => each.id === boardId);
      if (board === undefined) return null;
      await tx.execute(sql`delete from boards where id = ${boardId}`);
      return { title: board.title, boards: [...subtree] };
    });
  }

  async trashedWorkspaces(): Promise<TrashedWorkspaceRow[]> {
    return this.db.execute<TrashedWorkspaceRow>(sql`
      select w.id, w.name, w.deleted_by as "deletedById",
        (select u.display_name from users u where u.id = w.deleted_by) as "deletedByName",
        w.deleted_at as "deletedAt",
        (select count(*)::int from boards b where b.workspace_id = w.id and b.deleted_at is null)
          as "boardCount"
      from workspaces w
      where w.deleted_at is not null
      order by w.deleted_at desc, w.id`);
  }

  async restoreWorkspace(workspaceId: WorkspaceId): Promise<boolean> {
    const rows = await this.db.execute<{ id: string }>(sql`
      update workspaces set deleted_at = null, deleted_by = null, updated_at = now()
      where id = ${workspaceId} and deleted_at is not null
      returning id`);
    return rows.length > 0;
  }

  async purgeWorkspace(
    workspaceId: WorkspaceId,
  ): Promise<{ name: string; files: StoredFile[]; boards: PurgedBoard[] } | null> {
    return this.db.transaction(async (tx) => {
      const [found] = await tx.execute<{ name: string }>(sql`
        select name from workspaces where id = ${workspaceId} and deleted_at is not null`);
      if (found === undefined) return null;
      const files = await tx.execute<StoredFile>(sql`
        select storage_key as "storageKey", metadata from assets where workspace_id = ${workspaceId}`);
      const boards = await tx.execute<PurgedBoard>(sql`
        select id, (thumbnail_version is not null) as "hasPictures"
        from boards where workspace_id = ${workspaceId}`);
      await tx.execute(sql`delete from workspaces where id = ${workspaceId}`);
      return { name: found.name, files: [...files], boards: [...boards] };
    });
  }

  async trashedCards(boardId: BoardId): Promise<TrashedCardRow[]> {
    return this.db.execute<TrashedCardRow>(sql`
      select e.id, e.type, e.parent_element_id as "parentElementId", e.x, e.y, e.width, e.height,
        e.rotation, e.locked, e.tags, e.data, e.content, e.search_text as "label",
        e.linked_board_id as "linkedBoardId", e.deleted_at as "deletedAt"
      from board_elements e
      join boards b on b.id = e.board_id and b.deleted_at is null
      where e.board_id = ${boardId} and e.deleted_at is not null
      order by e.deleted_at desc, e.z_index desc
      limit 1000`);
  }

  async purgeCards(boardId: BoardId, ids: readonly string[]): Promise<number> {
    return this.db.transaction(async (tx) => {
      const [counted] = await tx.execute<{ cards: number }>(sql`
        with gone as (
          delete from board_elements
          where board_id = ${boardId} and deleted_at is not null and id in ${ids}
          returning id
        ), comments_gone as (
          delete from comments c using gone where c.element_id = gone.id
        )
        select count(*)::int as cards from gone`);
      await tx.execute(DELETE_ORPHANED_MENTIONS);
      return counted?.cards ?? 0;
    });
  }

  async expiredWorkspaces(cutoff: Date): Promise<WorkspaceId[]> {
    const rows = await this.db.execute<{ id: string }>(sql`
      select id from workspaces where deleted_at < ${asTimestamptz(cutoff)}`);
    return rows.map((row) => row.id as WorkspaceId);
  }

  async purgeExpiredBoards(cutoff: Date): Promise<PurgedBoard[]> {
    return [
      ...(await this.db.execute<PurgedBoard>(sql`
        delete from boards b
        using workspaces w
        where w.id = b.workspace_id and w.deleted_at is null and b.deleted_at < ${asTimestamptz(cutoff)}
        returning b.id, (b.thumbnail_version is not null) as "hasPictures"`)),
    ];
  }

  async purgeExpiredCards(cutoff: Date): Promise<number> {
    return this.db.transaction(async (tx) => {
      const [counted] = await tx.execute<{ cards: number }>(sql`
        with gone as (
          delete from board_elements e
          using boards b
          where b.id = e.board_id and b.deleted_at is null and e.deleted_at < ${asTimestamptz(cutoff)}
          returning e.id
        ), comments_gone as (
          delete from comments c using gone where c.element_id = gone.id
        )
        select count(*)::int as cards from gone`);
      await tx.execute(DELETE_ORPHANED_MENTIONS);
      return counted?.cards ?? 0;
    });
  }

  // A file named by a card in the trash still counts as named.
  async sweepFiles(now: Date, cutoff: Date): Promise<StoredFile[]> {
    return this.db.transaction(async (tx) => {
      const assetIdValues = sql.raw(
        ASSET_FIELDS.map((field) => `(e.data->>'${field}')`).join(', '),
      );
      await tx.execute(sql`
        create temporary table named_assets on commit drop as
        select value as id
        from board_elements e, lateral (values ${assetIdValues}) as refs(value)
        where value is not null
        union
        select unnest(asset_ids)::text from board_templates`);
      await tx.execute(sql`
        update assets set unreferenced_since = ${asTimestamptz(now)}
        where unreferenced_since is null and id::text not in (select id from named_assets)`);
      await tx.execute(sql`
        update assets set unreferenced_since = null
        where unreferenced_since is not null and id::text in (select id from named_assets)`);
      return [
        ...(await tx.execute<StoredFile>(sql`
          delete from assets where unreferenced_since < ${asTimestamptz(cutoff)}
          returning storage_key as "storageKey", metadata`)),
      ];
    });
  }

  private async deletedTogether(tx: Executor & Pick<Database, 'execute'>, boardId: BoardId) {
    const rows = await tx.execute<{ id: string }>(sql`
      with recursive tree as (
        select id, deleted_at from boards where id = ${boardId}
        union all
        select c.id, c.deleted_at
        from tree t join boards c on c.parent_board_id = t.id and c.deleted_at = t.deleted_at
      )
      select id from tree`);
    return rows.map((row) => row.id);
  }
}
