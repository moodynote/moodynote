import {
  newMentionId,
  newNotificationId,
  type BoardId,
  type EmailMode,
  type NotificationKind,
  type NotificationPayload,
  type UserId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, inArray, isNull, lte, notInArray, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import {
  boards,
  mentions,
  notificationPreferences,
  notifications,
  users,
  type NotificationPreferenceRow,
  type NotificationRow,
} from '../../database/schema';

export type UnsentNotification = NotificationRow & { email: string };

export type DigestReader = {
  userId: string;
  email: string;
  timeZone: string | null;
  digestSentAt: Date | null;
  kinds: NotificationKind[];
};

const EMAIL_ROUND_LOCK = 66_067;

export type IndexedMention = {
  sourceId: string;
  userId: string | null;
  boardId: string | null;
};

export type MentionSource =
  | { type: 'comment'; sourceId: string; boardId: BoardId; workspaceId: WorkspaceId }
  | { type: 'note'; boardId: BoardId; workspaceId: WorkspaceId };

@Injectable()
export class NotificationRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async insert(
    rows: { userId: string; payload: NotificationPayload; emailedAt: Date | null }[],
  ): Promise<void> {
    if (rows.length === 0) return;
    await this.db.insert(notifications).values(
      rows.map((row) => ({
        id: newNotificationId(),
        userId: row.userId,
        type: row.payload.kind,
        payload: row.payload,
        emailedAt: row.emailedAt,
      })),
    );
  }

  async listFor(userId: UserId, limit: number): Promise<NotificationRow[]> {
    return this.db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(limit);
  }

  async countUnread(userId: UserId): Promise<number> {
    const [row] = await this.db
      .select({ unread: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return row?.unread ?? 0;
  }

  async preferencesOf(userId: UserId): Promise<NotificationPreferenceRow[]> {
    return this.db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId));
  }

  async timeZoneOf(userId: UserId): Promise<string | null> {
    const [row] = await this.db
      .select({ timeZone: users.timeZone })
      .from(users)
      .where(eq(users.id, userId));
    return row?.timeZone ?? null;
  }

  async savePreferences(
    userId: UserId,
    preferences: readonly { kind: NotificationKind; email: EmailMode }[],
    timeZone: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const preference of preferences) {
        await tx
          .insert(notificationPreferences)
          .values({ userId, eventType: preference.kind, emailMode: preference.email })
          .onConflictDoUpdate({
            target: [notificationPreferences.userId, notificationPreferences.eventType],
            set: { emailMode: preference.email },
          });
      }
      await tx.update(users).set({ timeZone }).where(eq(users.id, userId));
    });
  }

  async wantingEmail(userIds: readonly string[], kind: NotificationKind): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const rows = await this.db
      .select({ userId: notificationPreferences.userId })
      .from(notificationPreferences)
      .where(
        and(
          inArray(notificationPreferences.userId, [...userIds]),
          eq(notificationPreferences.eventType, kind),
          notInArray(notificationPreferences.emailMode, ['off']),
        ),
      );
    return new Set(rows.map((row) => row.userId));
  }

  async tryRunExclusively(round: () => Promise<void>): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [held] = await tx.execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(${EMAIL_ROUND_LOCK}) as locked`,
      );
      if (held?.locked !== true) return false;
      await round();
      return true;
    });
  }

  async unsentImmediate(createdBefore: Date): Promise<UnsentNotification[]> {
    const rows = await this.db
      .select({ notification: notifications, email: users.email })
      .from(notifications)
      .innerJoin(users, eq(users.id, notifications.userId))
      .innerJoin(
        notificationPreferences,
        and(
          eq(notificationPreferences.userId, notifications.userId),
          eq(notificationPreferences.eventType, notifications.type),
        ),
      )
      .where(
        and(
          isNull(notifications.emailedAt),
          lte(notifications.createdAt, createdBefore),
          eq(notificationPreferences.emailMode, 'immediate'),
          isNull(users.deletedAt),
        ),
      )
      .orderBy(notifications.createdAt);
    return rows.map((row) => ({ ...row.notification, email: row.email }));
  }

  async digestReaders(): Promise<DigestReader[]> {
    const rows = await this.db
      .select({
        userId: users.id,
        email: users.email,
        timeZone: users.timeZone,
        digestSentAt: users.digestSentAt,
        kind: notificationPreferences.eventType,
      })
      .from(notificationPreferences)
      .innerJoin(users, eq(users.id, notificationPreferences.userId))
      .where(and(eq(notificationPreferences.emailMode, 'digest'), isNull(users.deletedAt)));
    const readersByUserId = new Map<string, DigestReader>();
    for (const row of rows) {
      const reader = readersByUserId.get(row.userId) ?? { ...row, kinds: [] };
      reader.kinds.push(row.kind);
      readersByUserId.set(row.userId, reader);
    }
    return [...readersByUserId.values()];
  }

  async unsentOf(userId: string, kinds: readonly NotificationKind[]): Promise<NotificationRow[]> {
    if (kinds.length === 0) return [];
    return this.db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, userId),
          isNull(notifications.emailedAt),
          inArray(notifications.type, [...kinds]),
        ),
      )
      .orderBy(notifications.createdAt);
  }

  async markEmailed(ids: readonly string[], at: Date): Promise<void> {
    if (ids.length === 0) return;
    await this.db
      .update(notifications)
      .set({ emailedAt: at })
      .where(inArray(notifications.id, [...ids]));
  }

  async markDigestSent(userId: string, at: Date): Promise<void> {
    await this.db.update(users).set({ digestSentAt: at }).where(eq(users.id, userId));
  }

  async letGoUnsent(createdBefore: Date, at: Date): Promise<void> {
    await this.db
      .update(notifications)
      .set({ emailedAt: at })
      .where(and(isNull(notifications.emailedAt), lte(notifications.createdAt, createdBefore)));
  }

  async markAllRead(userId: UserId): Promise<void> {
    await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  }

  async remove(userId: UserId, id: string): Promise<void> {
    await this.db
      .delete(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.id, id)));
  }

  async removeAll(userId: UserId): Promise<void> {
    await this.db.delete(notifications).where(eq(notifications.userId, userId));
  }

  async findPeopleByIds(ids: readonly string[]) {
    if (ids.length === 0) return [];
    return this.db
      .select({ id: users.id, name: users.displayName, avatarVersion: users.avatarVersion })
      .from(users)
      .where(inArray(users.id, [...ids]));
  }

  async boardTitles(ids: readonly string[]) {
    if (ids.length === 0) return [];
    return this.db
      .select({ id: boards.id, title: boards.title })
      .from(boards)
      .where(and(inArray(boards.id, [...ids]), isNull(boards.deletedAt)));
  }

  async boardsOfWorkspace(workspaceId: WorkspaceId, ids: readonly string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select({ id: boards.id })
      .from(boards)
      .where(
        and(
          eq(boards.workspaceId, workspaceId),
          inArray(boards.id, [...ids]),
          isNull(boards.deletedAt),
        ),
      );
    return rows.map((row) => row.id);
  }

  async mentionsOf(source: MentionSource): Promise<IndexedMention[]> {
    return this.db
      .select({
        sourceId: mentions.sourceId,
        userId: mentions.mentionedUserId,
        boardId: mentions.mentionedBoardId,
      })
      .from(mentions)
      .where(this.whereSource(source));
  }

  async replaceMentions(source: MentionSource, current: readonly IndexedMention[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(mentions).where(this.whereSource(source));
      if (current.length === 0) return;
      await tx.insert(mentions).values(
        current.map((mention) => ({
          id: newMentionId(),
          sourceType: source.type,
          sourceId: mention.sourceId,
          boardId: source.boardId,
          workspaceId: source.workspaceId,
          mentionedUserId: mention.userId,
          mentionedBoardId: mention.boardId,
        })),
      );
    });
  }

  async forgetComments(commentIds: readonly string[]): Promise<void> {
    if (commentIds.length === 0) return;
    await this.db
      .delete(mentions)
      .where(and(eq(mentions.sourceType, 'comment'), inArray(mentions.sourceId, [...commentIds])));
  }

  private whereSource(source: MentionSource) {
    return source.type === 'comment'
      ? and(eq(mentions.sourceType, 'comment'), eq(mentions.sourceId, source.sourceId))
      : and(eq(mentions.sourceType, 'note'), eq(mentions.boardId, source.boardId));
  }
}
