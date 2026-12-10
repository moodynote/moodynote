import type { AssetMetadata, AssetMimeType } from '@moodynote/shared-types';
import { integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, primaryId } from './columns';
import { users } from './users';
import { workspaces } from './workspaces';

export const assets = pgTable(
  'assets',
  {
    id: primaryId(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    sha256: text('sha256').notNull(),
    mimeType: text('mime_type').$type<AssetMimeType>().notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    storageKey: text('storage_key').notNull(),
    originalFilename: text('original_filename'),
    metadata: jsonb('metadata').$type<AssetMetadata>().notNull().default({}),
    // Null while a card, trashed ones included, still points at the file.
    unreferencedSince: timestamp('unreferenced_since', { withTimezone: true }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  // Deduplicated within a workspace only, so no workspace can read another's file.
  (table) => [uniqueIndex('assets_workspace_sha256_unique').on(table.workspaceId, table.sha256)],
);

export type AssetRow = typeof assets.$inferSelect;
