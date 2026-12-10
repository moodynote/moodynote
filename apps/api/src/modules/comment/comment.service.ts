import {
  commentTextOf,
  hasWorkspaceRole,
  newCommentId,
  type BoardId,
  type Comment,
  type CommentBody,
  type CommentCreate,
  type CommentId,
  type ElementId,
  type UserId,
  type WorkspaceId,
  type WorkspaceRole,
} from '@moodynote/shared-types';
import { Injectable, Logger } from '@nestjs/common';
import {
  CommentAuthorOnlyError,
  CommentNestingTooDeepError,
  CommentNotFoundError,
} from '../../common/errors/app-error';
import { BoardRepository } from '../board/board.repository';
import { NotificationService } from '../notification/notification.service';
import { RealtimeNotifier } from '../realtime/realtime-notifier';
import { WebhookService } from '../webhook/webhook.service';
import { avatarAddress } from '../user/user.repository';
import { CommentMentions } from './comment-mentions';
import { CommentRepository, type CommentWithAuthor } from './comment.repository';

const toComment = (row: CommentWithAuthor): Comment => ({
  id: row.id as CommentId,
  boardId: row.boardId as BoardId,
  elementId: row.elementId as ElementId,
  parentCommentId: row.parentCommentId as CommentId | null,
  author: {
    id: row.authorId as UserId,
    displayName: row.authorName,
    avatarUrl: avatarAddress(row.authorId, row.authorAvatarVersion),
    handColor: row.authorHandColor,
  },
  body: row.richText,
  resolvedAt: row.resolvedAt?.toISOString() ?? null,
  resolvedBy: row.resolvedBy as UserId | null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export type Actor = { id: UserId; role: WorkspaceRole };

@Injectable()
export class CommentService {
  private readonly logger = new Logger(CommentService.name);

  constructor(
    private readonly comments: CommentRepository,
    private readonly realtime: RealtimeNotifier,
    private readonly mentions: CommentMentions,
    private readonly notifications: NotificationService,
    private readonly boards: BoardRepository,
    private readonly webhooks: WebhookService,
  ) {}

  async list(boardId: BoardId): Promise<Comment[]> {
    return (await this.comments.listByBoard(boardId)).map(toComment);
  }

  async create(boardId: BoardId, authorId: UserId, input: CommentCreate): Promise<Comment> {
    let elementId = input.elementId;
    if (input.parentCommentId !== null) {
      const parent = await this.require(boardId, input.parentCommentId);
      if (parent.parentCommentId !== null) throw new CommentNestingTooDeepError(parent.id);
      elementId = parent.elementId as ElementId;
    }

    const threadAuthorIds =
      input.parentCommentId === null
        ? []
        : (await this.comments.listThread(input.parentCommentId)).map(
            (comment) => comment.authorId,
          );
    const id = newCommentId();
    const body = await this.mentions.settle(boardId, input.body);
    await this.comments.insert({
      id,
      boardId,
      elementId,
      authorId,
      richText: body,
      parentCommentId: input.parentCommentId,
    });
    await this.broadcastToBoard(boardId);
    await this.notify(boardId, {
      commentId: id,
      elementId,
      authorId,
      body,
      thread: threadAuthorIds,
    });
    const created = await this.require(boardId, id);
    await this.webhooks.commentCreated({
      boardId,
      cardId: elementId,
      commentId: id,
      author: { id: authorId, name: created.authorName },
      text: commentTextOf(body),
    });
    return toComment(created);
  }

  async edit(boardId: BoardId, actor: Actor, id: CommentId, body: CommentBody): Promise<Comment> {
    const comment = await this.require(boardId, id);
    if (comment.authorId !== actor.id) throw new CommentAuthorOnlyError(id);
    const settled = await this.mentions.settle(boardId, body);
    await this.comments.updateText(id, settled);
    await this.broadcastToBoard(boardId);
    await this.notify(boardId, {
      commentId: id,
      elementId: comment.elementId as ElementId,
      authorId: actor.id,
      body: settled,
      thread: [],
    });
    return toComment(await this.require(boardId, id));
  }

  async remove(boardId: BoardId, actor: Actor, id: CommentId): Promise<void> {
    const comment = await this.require(boardId, id);
    if (comment.authorId !== actor.id && !hasWorkspaceRole(actor.role, 'owner')) {
      throw new CommentAuthorOnlyError(id);
    }
    const removedIds =
      comment.parentCommentId === null
        ? (await this.comments.listThread(id)).map((each) => each.id)
        : [id];
    await this.comments.remove(id);
    await this.broadcastToBoard(boardId);
    await this.notifications.commentsRemoved(removedIds);
  }

  async setResolved(
    boardId: BoardId,
    actor: Actor,
    id: CommentId,
    resolved: boolean,
  ): Promise<void> {
    const comment = await this.require(boardId, id);
    const threadRoot =
      comment.parentCommentId === null
        ? comment
        : await this.require(boardId, comment.parentCommentId as CommentId);
    await this.comments.setResolved(threadRoot.id as CommentId, resolved ? actor.id : null);
    await this.broadcastToBoard(boardId);
  }

  private async require(boardId: BoardId, id: CommentId): Promise<CommentWithAuthor> {
    const row = await this.comments.findById(id);
    if (row?.boardId !== boardId) throw new CommentNotFoundError(id);
    return row;
  }

  // The comment is already saved, so a failed notification is logged and not thrown.
  private async notify(
    boardId: BoardId,
    written: {
      commentId: CommentId;
      elementId: ElementId;
      authorId: UserId;
      body: CommentBody;
      thread: readonly string[];
    },
  ): Promise<void> {
    try {
      const board = await this.boards.findById(boardId);
      if (board === null) return;
      await this.notifications.commentWritten({
        ...written,
        place: {
          workspaceId: board.workspaceId as WorkspaceId,
          boardId,
          boardTitle: board.title,
          elementId: written.elementId,
        },
      });
    } catch (error) {
      this.logger.warn(`Could not tell anyone of comment ${written.commentId}: ${String(error)}`);
    }
  }

  private async broadcastToBoard(boardId: BoardId): Promise<void> {
    await this.realtime.commentsChanged(boardId);
  }
}
