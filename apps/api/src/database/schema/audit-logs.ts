import type { AuditAction, AuditTarget } from '@moodynote/shared-types';
import { index, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, primaryId } from './columns';
import { users } from './users';

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: primaryId(),
    // Null for the system, and for someone refused at the sign-in.
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').$type<AuditAction>().notNull(),
    targetType: text('target_type').$type<AuditTarget>(),
    targetId: text('target_id'),
    metadata: jsonb('metadata')
      .$type<Record<string, string | number | boolean | null>>()
      .notNull()
      .default({}),
    ipAddress: text('ip_address'),
    createdAt: createdAt(),
  },
  (table) => [
    index('audit_logs_created_idx').on(table.createdAt),
    index('audit_logs_actor_idx').on(table.actorId),
    index('audit_logs_action_idx').on(table.action),
  ],
);

export type AuditLogRow = typeof auditLogs.$inferSelect;
