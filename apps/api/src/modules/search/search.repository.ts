import type {
  BoardId,
  ElementId,
  SearchResult,
  WorkspaceId,
  WorkspaceTags,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, ilike, isNull, ne, sql, type SQL } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import { boardElements, boards } from '../../database/schema';

const MAX_BOARD_RESULTS = 20;
const MAX_CARD_RESULTS = 50;

const MAX_CARD_TEXT_LENGTH = 200;

const toTextArray = (values: readonly string[]): SQL =>
  sql`array[${sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )}]::text[]`;

@Injectable()
export class SearchRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  // Words hold lower-case letters and digits only, so each is safe in a LIKE and a tsquery.
  async search(
    workspaceId: WorkspaceId,
    words: readonly string[],
    tags: readonly string[],
  ): Promise<SearchResult> {
    const fullTextQuery =
      words.length === 0
        ? null
        : sql`to_tsquery('simple', ${words.map((word) => `${word}:*`).join(' & ')})`;

    const boardRows = await this.db
      .select({
        id: boards.id,
        title: boards.title,
        icon: boards.icon,
        iconColor: boards.iconColor,
        tags: boards.tags,
      })
      .from(boards)
      .where(
        and(
          eq(boards.workspaceId, workspaceId),
          isNull(boards.deletedAt),
          ...words.map((word) => ilike(boards.title, `%${word}%`)),
          ...(tags.length === 0 ? [] : [sql`${boards.tags} @> ${toTextArray(tags)}`]),
        ),
      )
      .orderBy(asc(boards.title))
      .limit(MAX_BOARD_RESULTS);

    const cardRows = await this.db
      .select({
        id: boardElements.id,
        boardId: boardElements.boardId,
        boardTitle: boards.title,
        type: boardElements.type,
        text: sql<string>`left(coalesce(${boardElements.searchText}, ''), ${MAX_CARD_TEXT_LENGTH})`,
        tags: boardElements.tags,
      })
      .from(boardElements)
      .innerJoin(boards, eq(boards.id, boardElements.boardId))
      .where(
        and(
          eq(boards.workspaceId, workspaceId),
          isNull(boards.deletedAt),
          isNull(boardElements.deletedAt),
          ne(boardElements.type, 'container'),
          ...(fullTextQuery === null ? [] : [sql`${boardElements.searchTsv} @@ ${fullTextQuery}`]),
          ...(tags.length === 0 ? [] : [sql`${boardElements.tags} @> ${toTextArray(tags)}`]),
        ),
      )
      .orderBy(
        ...(fullTextQuery === null
          ? []
          : [desc(sql`ts_rank(${boardElements.searchTsv}, ${fullTextQuery})`)]),
        desc(boardElements.updatedAt),
      )
      .limit(MAX_CARD_RESULTS);

    return {
      boards: boardRows.map((row) => ({ ...row, id: row.id as BoardId })),
      cards: cardRows.map((row) => ({
        ...row,
        id: row.id as ElementId,
        boardId: row.boardId as BoardId,
        type: row.type,
      })),
    };
  }

  async tags(workspaceId: WorkspaceId): Promise<WorkspaceTags> {
    const rows = await this.db.execute<{ tag: string; count: number }>(sql`
      select tag, count(*)::int as count from (
        select unnest(${boards.tags}) as tag from ${boards}
        where ${boards.workspaceId} = ${workspaceId} and ${boards.deletedAt} is null
        union all
        select unnest(${boardElements.tags}) from ${boardElements}
        join ${boards} on ${boards.id} = ${boardElements.boardId}
        where ${boards.workspaceId} = ${workspaceId} and ${boards.deletedAt} is null
          and ${boardElements.deletedAt} is null
      ) as used
      group by tag
      order by count desc, tag asc
      limit 200
    `);
    return { tags: [...rows].map((row) => ({ tag: row.tag, count: Number(row.count) })) };
  }
}
