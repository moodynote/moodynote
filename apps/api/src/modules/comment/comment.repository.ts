import type {
  BoardId,
  CommentBody,
  CommentId,
  ElementId,
  HandColorName,
  UserId,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { asc, eq, or } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import { comments, users, type CommentRow } from '../../database/schema';

export type CommentWithAuthor = CommentRow & {
  authorName: string;
  authorAvatarVersion: string | null;
  authorHandColor: HandColorName;
};

@Injectable()
export class CommentRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  private selectWithAuthor() {
    return this.db
      .select({
        id: comments.id,
        boardId: comments.boardId,
        elementId: comments.elementId,
        authorId: comments.authorId,
        richText: comments.richText,
        parentCommentId: comments.parentCommentId,
        resolvedAt: comments.resolvedAt,
        resolvedBy: comments.resolvedBy,
        createdAt: comments.createdAt,
        updatedAt: comments.updatedAt,
        authorName: users.displayName,
        authorAvatarVersion: users.avatarVersion,
        authorHandColor: users.handColor,
      })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId));
  }

  async listByBoard(boardId: BoardId): Promise<CommentWithAuthor[]> {
    return this.selectWithAuthor()
      .where(eq(comments.boardId, boardId))
      .orderBy(asc(comments.createdAt), asc(comments.id));
  }

  async findById(id: CommentId): Promise<CommentWithAuthor | null> {
    const [row] = await this.selectWithAuthor().where(eq(comments.id, id)).limit(1);
    return row ?? null;
  }

  async insert(comment: {
    id: CommentId;
    boardId: BoardId;
    elementId: ElementId;
    authorId: UserId;
    richText: CommentBody;
    parentCommentId: CommentId | null;
  }): Promise<void> {
    await this.db.insert(comments).values(comment);
  }

  async updateText(id: CommentId, richText: CommentBody): Promise<void> {
    await this.db
      .update(comments)
      .set({ richText, updatedAt: new Date() })
      .where(eq(comments.id, id));
  }

  async setResolved(id: CommentId, resolverId: UserId | null): Promise<void> {
    await this.db
      .update(comments)
      .set({ resolvedAt: resolverId === null ? null : new Date(), resolvedBy: resolverId })
      .where(eq(comments.id, id));
  }

  async listThread(rootId: CommentId): Promise<{ id: string; authorId: string }[]> {
    return this.db
      .select({ id: comments.id, authorId: comments.authorId })
      .from(comments)
      .where(or(eq(comments.id, rootId), eq(comments.parentCommentId, rootId)));
  }

  // Deleting the first comment of a thread cascades to its replies.
  async remove(id: CommentId): Promise<void> {
    await this.db.delete(comments).where(eq(comments.id, id));
  }
}
