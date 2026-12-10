import {
  GLOBAL_ROLES,
  HAND_COLOR_NAMES,
  PALETTE_NAMES,
  type GlobalRole,
  type HandColorName,
  type PaletteName,
} from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import { boolean, check, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, deletedAt, inList, primaryId, updatedAt } from './columns';

export const users = pgTable(
  'users',
  {
    id: primaryId(),
    email: text('email').notNull(),
    // Null for OIDC-only accounts.
    passwordHash: text('password_hash'),
    oidcSubject: text('oidc_subject'),
    displayName: text('display_name').notNull(),
    firstName: text('first_name'),
    lastName: text('last_name'),
    // A fresh uuid per upload that only busts the cache; null for no picture.
    avatarVersion: uuid('avatar_asset_id'),
    handColor: text('hand_color').$type<HandColorName>().notNull(),
    palette: text('palette').$type<PaletteName>(),
    globalRole: text('global_role').$type<GlobalRole>().notNull().default('member'),
    isActive: boolean('is_active').notNull().default(true),
    timeZone: text('time_zone'),
    digestSentAt: timestamp('digest_sent_at', { withTimezone: true }),
    deletionDueAt: timestamp('deletion_due_at', { withTimezone: true }),
    welcomedAt: timestamp('welcomed_at', { withTimezone: true }),
    practicedAt: timestamp('practiced_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (table) => [
    // Partial, so that a deleted user's email becomes reusable.
    uniqueIndex('users_email_unique')
      .on(table.email)
      .where(sql`${table.deletedAt} is null`),
    uniqueIndex('users_oidc_subject_unique')
      .on(table.oidcSubject)
      .where(sql`${table.oidcSubject} is not null`),
    check('users_global_role_check', sql`${table.globalRole} in (${inList(GLOBAL_ROLES)})`),
    check('users_hand_color_check', sql`${table.handColor} in (${inList(HAND_COLOR_NAMES)})`),
    check(
      'users_palette_check',
      sql`${table.palette} is null or ${table.palette} in (${inList(PALETTE_NAMES)})`,
    ),
    check(
      'users_authentication_method_check',
      sql`${table.deletedAt} is not null or ${table.passwordHash} is not null or ${table.oidcSubject} is not null`,
    ),
    check('users_email_lowercase_check', sql`${table.email} = lower(${table.email})`),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
