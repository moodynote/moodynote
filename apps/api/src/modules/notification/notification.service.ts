import type { NoteMention } from '@moodynote/board-doc';
import {
  NOTIFICATION_EXCERPT_LENGTH,
  NOTIFICATION_KINDS,
  commentTextOf,
  mentionsOf,
  notificationPayloadSchema,
  type BoardId,
  type CommentBody,
  type CommentId,
  type ElementId,
  type Notification,
  type NotificationId,
  type NotificationList,
  type NotificationPayload,
  type NotificationPreferences,
  type NotificationPreferencesUpdate,
  type UserId,
  type WorkspaceId,
  type WorkspaceRole,
} from '@moodynote/shared-types';
import { Injectable } from '@nestjs/common';
import { PermissionRepository } from '../permission/permission.repository';
import type { NotificationRow } from '../../database/schema';
import { MailService } from '../mail/mail.service';
import { RealtimeNotifier } from '../realtime/realtime-notifier';
import { WebhookService } from '../webhook/webhook.service';
import { avatarAddress } from '../user/user.repository';
import { NotificationRepository, type IndexedMention } from './notification.repository';

const BELL_NOTIFICATION_LIMIT = 50;

export const excerptOf = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length <= NOTIFICATION_EXCERPT_LENGTH
    ? line
    : `${line.slice(0, NOTIFICATION_EXCERPT_LENGTH - 1).trimEnd()}…`;
};

export type Place = {
  workspaceId: WorkspaceId;
  boardId: BoardId;
  boardTitle: string;
  elementId: ElementId;
};

@Injectable()
export class NotificationService {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly realtime: RealtimeNotifier,
    private readonly permissions: PermissionRepository,
    private readonly mail: MailService,
    private readonly webhooks: WebhookService,
  ) {}

  async list(userId: UserId): Promise<NotificationList> {
    const [rows, unread] = await Promise.all([
      this.notifications.listFor(userId, BELL_NOTIFICATION_LIMIT),
      this.notifications.countUnread(userId),
    ]);
    return { items: await this.describe(rows), unread };
  }

  async describe(rows: readonly NotificationRow[]): Promise<Notification[]> {
    const parsed = rows.flatMap((row) => {
      const parseResult = notificationPayloadSchema.safeParse(row.payload);
      return parseResult.success ? [{ row, payload: parseResult.data }] : [];
    });

    const actorIds = new Set(parsed.flatMap(({ payload }) => payload.actorId ?? []));
    const boardIds = new Set(
      parsed.flatMap(({ payload }) => (payload.kind === 'workspace' ? [] : payload.boardId)),
    );
    const [people, titles] = await Promise.all([
      this.notifications.findPeopleByIds([...actorIds]),
      this.notifications.boardTitles([...boardIds]),
    ]);
    const peopleById = new Map(people.map((person) => [person.id, person]));
    const titlesByBoardId = new Map(titles.map((board) => [board.id, board.title]));

    return parsed.map(({ row, payload }): Notification => {
      const actor = payload.actorId === null ? undefined : peopleById.get(payload.actorId);
      return {
        id: row.id as Notification['id'],
        createdAt: row.createdAt.toISOString(),
        readAt: row.readAt?.toISOString() ?? null,
        actor:
          actor === undefined
            ? null
            : {
                id: actor.id as UserId,
                name: actor.name,
                avatarUrl: avatarAddress(actor.id, actor.avatarVersion),
              },
        boardTitle:
          payload.kind === 'workspace'
            ? null
            : (titlesByBoardId.get(payload.boardId) ?? payload.boardTitle),
        payload,
      };
    });
  }

  async preferences(userId: UserId): Promise<NotificationPreferences> {
    const [saved, timeZone, sender] = await Promise.all([
      this.notifications.preferencesOf(userId),
      this.notifications.timeZoneOf(userId),
      this.mail.sender(),
    ]);
    const byKind = new Map(saved.map((preference) => [preference.eventType, preference]));
    return {
      items: NOTIFICATION_KINDS.map((kind) => ({
        kind,
        email: byKind.get(kind)?.emailMode ?? 'off',
      })),
      timeZone,
      emailAvailable: sender !== null,
    };
  }

  async savePreferences(
    userId: UserId,
    update: NotificationPreferencesUpdate,
  ): Promise<NotificationPreferences> {
    await this.notifications.savePreferences(userId, update.items, update.timeZone);
    await this.realtime.notificationsChanged([userId]);
    return this.preferences(userId);
  }

  async markAllRead(userId: UserId): Promise<void> {
    await this.notifications.markAllRead(userId);
  }

  async remove(userId: UserId, id: NotificationId): Promise<void> {
    await this.notifications.remove(userId, id);
    await this.realtime.notificationsChanged([userId]);
  }

  async removeAll(userId: UserId): Promise<void> {
    await this.notifications.removeAll(userId);
    await this.realtime.notificationsChanged([userId]);
  }

  /** The thread lists who wrote in it before, for a new reply, and is empty otherwise. */
  async commentWritten(input: {
    place: Place;
    commentId: CommentId;
    authorId: UserId;
    body: CommentBody;
    thread: readonly string[];
  }): Promise<void> {
    const { place, commentId, authorId, body } = input;
    const source = {
      type: 'comment' as const,
      sourceId: commentId,
      boardId: place.boardId,
      workspaceId: place.workspaceId,
    };
    const mentions = mentionsOf(body);
    const before = await this.notifications.mentionsOf(source);
    await this.notifications.replaceMentions(
      source,
      mentions.map((mention) => ({
        sourceId: commentId,
        userId: mention.attrs.mentionSuggestionChar === '@' ? mention.attrs.id : null,
        boardId: mention.attrs.mentionSuggestionChar === '#' ? mention.attrs.id : null,
      })),
    );

    const mentioned = new Set(
      mentions.flatMap((mention) =>
        mention.attrs.mentionSuggestionChar === '@' ? mention.attrs.id : [],
      ),
    );
    const alreadyMentioned = new Set(before.flatMap((mention) => mention.userId ?? []));
    const excerpt = excerptOf(commentTextOf(body));
    await this.tell(
      [...mentioned].filter((id) => !alreadyMentioned.has(id)),
      { kind: 'mention', source: 'comment', actorId: authorId, commentId, excerpt, ...place },
    );
    await this.tell(
      input.thread.filter((id) => !mentioned.has(id)),
      { kind: 'comment', actorId: authorId, commentId, excerpt, ...place },
    );
  }

  async commentsRemoved(commentIds: readonly string[]): Promise<void> {
    await this.notifications.forgetComments(commentIds);
  }

  async notesSaved(input: {
    workspaceId: WorkspaceId;
    boardId: BoardId;
    boardTitle: string;
    mentions: readonly NoteMention[];
  }): Promise<void> {
    const { workspaceId, boardId, boardTitle } = input;
    const source = { type: 'note' as const, boardId, workspaceId };
    if (input.mentions.length === 0) {
      await this.notifications.replaceMentions(source, []);
      return;
    }

    const before = await this.notifications.mentionsOf(source);
    const known = new Set(before.flatMap((mention) => mention.userId ?? []));
    const mentionedUserIds = new Set(
      input.mentions.flatMap((mention) => (mention.char === '@' ? mention.id : [])),
    );
    const allowed = new Set(known);
    for (const id of mentionedUserIds) {
      if (!allowed.has(id) && (await this.hasAccess(id, workspaceId))) allowed.add(id);
    }
    const boardsInWorkspace = new Set(
      await this.notifications.boardsOfWorkspace(
        workspaceId,
        input.mentions.flatMap((mention) => (mention.char === '#' ? mention.id : [])),
      ),
    );

    const current: IndexedMention[] = [];
    const seen = new Set<string>();
    for (const mention of input.mentions) {
      const key = `${mention.elementId}:${mention.char}${mention.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (mention.char === '@' && allowed.has(mention.id)) {
        current.push({ sourceId: mention.elementId, userId: mention.id, boardId: null });
      } else if (mention.char === '#' && boardsInWorkspace.has(mention.id)) {
        current.push({ sourceId: mention.elementId, userId: null, boardId: mention.id });
      }
    }
    await this.notifications.replaceMentions(source, current);

    const alreadyMentioned = new Set(
      before.flatMap((mention) =>
        mention.userId === null ? [] : `${mention.sourceId}:${mention.userId}`,
      ),
    );
    for (const mention of input.mentions) {
      if (mention.char !== '@' || !allowed.has(mention.id)) continue;
      const key = `${mention.elementId}:${mention.id}`;
      if (alreadyMentioned.has(key)) continue;
      alreadyMentioned.add(key);
      const actorId =
        mention.authorId !== null && (await this.hasAccess(mention.authorId, workspaceId))
          ? (mention.authorId as UserId)
          : null;
      await this.tell([mention.id], {
        kind: 'mention',
        source: 'note',
        actorId,
        commentId: null,
        excerpt: excerptOf(mention.noteText),
        workspaceId,
        boardId,
        boardTitle,
        elementId: mention.elementId as ElementId,
      });
    }
  }

  async workspaceGiven(input: {
    userId: UserId;
    actorId: UserId;
    change: 'added' | 'role';
    workspaceId: WorkspaceId;
    workspaceName: string;
    rootBoardId: BoardId;
    role: WorkspaceRole;
  }): Promise<void> {
    const { userId, ...payload } = input;
    await this.tell([userId], { kind: 'workspace', ...payload });
  }

  private async tell(userIds: readonly string[], payload: NotificationPayload): Promise<void> {
    const recipients = [...new Set(userIds)].filter((id) => id !== payload.actorId) as UserId[];
    if (recipients.length === 0) return;
    const wantingEmail = await this.notifications.wantingEmail(recipients, payload.kind);
    const now = new Date();
    // Already marked emailed for whoever does not want this kind by email, so no round sends it.
    await this.notifications.insert(
      recipients.map((userId) => ({
        userId,
        payload,
        emailedAt: wantingEmail.has(userId) ? null : now,
      })),
    );
    await this.realtime.notificationsChanged(recipients);
    if (payload.kind === 'mention') {
      await this.webhooks.mentioned({
        boardId: payload.boardId,
        cardId: payload.elementId,
        source: payload.source,
        commentId: payload.commentId,
        userIds: recipients,
        byId: payload.actorId,
        excerpt: payload.excerpt,
      });
    }
  }

  private async hasAccess(userId: string, workspaceId: WorkspaceId): Promise<boolean> {
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return false;
    const sources = await this.permissions.findAccessSources(userId as UserId, workspaceId);
    return sources.length > 0;
  }
}
