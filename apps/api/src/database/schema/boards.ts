import {
  ELEMENT_TYPES,
  TEMPLATE_KINDS,
  type ElementType,
  type RichTextNode,
  type TemplateKind,
} from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { createdAt, deletedAt, inList, primaryId, updatedAt } from './columns';
import { users } from './users';
import { workspaces } from './workspaces';

const tsvector = customType<{ data: string }>({
  dataType: () => 'tsvector',
});

const tags = () =>
  text('tags')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`);

// Drizzle has no built-in bytea column.
const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => 'bytea',
  toDriver: (value) => Buffer.from(value),
});

export const boards = pgTable(
  'boards',
  {
    id: primaryId(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    parentBoardId: uuid('parent_board_id').references((): AnyPgColumn => boards.id, {
      onDelete: 'cascade',
    }),
    title: text('title').notNull(),
    // Null lets every client derive an icon from the title.
    icon: text('icon'),
    iconColor: text('icon_color'),
    thumbnailVersion: integer('thumbnail_version'),
    tags: tags(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    deletedBy: uuid('deleted_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => [
    index('boards_workspace_idx')
      .on(table.workspaceId)
      .where(sql`${table.deletedAt} is null`),
    index('boards_parent_idx')
      .on(table.parentBoardId)
      .where(sql`${table.deletedAt} is null`),
    // One live root board per workspace.
    uniqueIndex('boards_workspace_root_unique')
      .on(table.workspaceId)
      .where(sql`${table.parentBoardId} is null and ${table.deletedAt} is null`),
    index('boards_tags_idx').using('gin', table.tags),
    check('boards_no_self_parent_check', sql`${table.parentBoardId} is distinct from ${table.id}`),
  ],
);

export const boardDocuments = pgTable('board_documents', {
  boardId: uuid('board_id')
    .primaryKey()
    .references(() => boards.id, { onDelete: 'cascade' }),
  state: bytea('state').notNull(),
  stateVector: bytea('state_vector').notNull(),
  projectedAt: timestamp('projected_at', { withTimezone: true }),
  updatedAt: updatedAt(),
});

export const boardVersions = pgTable(
  'board_versions',
  {
    id: primaryId(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    state: bytea('state').notNull(),
    label: text('label'),
    isManualCheckpoint: boolean('is_manual_checkpoint').notNull().default(false),
    elementCount: integer('element_count').notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (table) => [index('board_versions_board_idx').on(table.boardId, table.createdAt)],
);

export const boardTemplates = pgTable(
  'board_templates',
  {
    id: primaryId(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    kind: text('kind').$type<TemplateKind>().notNull(),
    state: bytea('state').notNull(),
    assetIds: uuid('asset_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (table) => [
    index('board_templates_workspace_idx').on(table.workspaceId),
    check('board_templates_kind_check', sql`${table.kind} in (${inList(TEMPLATE_KINDS)})`),
  ],
);

// A projection of the board document, written only by the projector.
export const boardElements = pgTable(
  'board_elements',
  {
    id: primaryId(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    // No foreign key: the projector writes rows in document order, not parent first.
    parentElementId: uuid('parent_element_id'),
    type: text('type').$type<ElementType>().notNull(),
    x: doublePrecision('x').notNull(),
    y: doublePrecision('y').notNull(),
    width: doublePrecision('width').notNull(),
    height: doublePrecision('height').notNull(),
    rotation: doublePrecision('rotation').notNull().default(0),
    zIndex: integer('z_index').notNull(),
    locked: boolean('locked').notNull().default(false),
    linkedBoardId: uuid('linked_board_id').references(() => boards.id, { onDelete: 'set null' }),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    content: jsonb('content').$type<RichTextNode[]>(),
    searchText: text('search_text'),
    searchTsv: tsvector('search_tsv').generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(search_text, ''))`,
    ),
    tags: tags(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (table) => [
    index('board_elements_board_idx')
      .on(table.boardId)
      .where(sql`${table.deletedAt} is null`),
    // One live Container per target board; deleted rows keep linked_board_id, so they are skipped.
    uniqueIndex('board_elements_linked_board_unique')
      .on(table.linkedBoardId)
      .where(sql`${table.linkedBoardId} is not null and ${table.deletedAt} is null`),
    check('board_elements_type_check', sql`${table.type} in (${inList(ELEMENT_TYPES)})`),
    index('board_elements_search_idx').using('gin', table.searchTsv),
    index('board_elements_tags_idx').using('gin', table.tags),
  ],
);

export type BoardRow = typeof boards.$inferSelect;
export type BoardDocumentRow = typeof boardDocuments.$inferSelect;
export type BoardVersionRow = typeof boardVersions.$inferSelect;
export type BoardTemplateRow = typeof boardTemplates.$inferSelect;
export type BoardElementRow = typeof boardElements.$inferSelect;
