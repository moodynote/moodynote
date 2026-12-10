import {
  FORMER_MEMBER_NAME,
  formerMemberEmail,
  type CommentBody,
  type UserId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import {
  apiKeys,
  assets,
  boardAccess,
  boardElements,
  boards,
  comments,
  mentions,
  notificationPreferences,
  notifications,
  userFavorites,
  userGroupMembers,
  userGroups,
  users,
  workspaceGroupAccess,
  workspaceMembers,
  workspaces,
} from '../../database/schema';

@Injectable()
export class AccountRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  memberships(userId: UserId) {
    return this.db
      .select({
        workspaceId: workspaces.id,
        name: workspaces.name,
        role: workspaceMembers.role,
        since: workspaceMembers.createdAt,
      })
      .from(workspaceMembers)
      .innerJoin(
        workspaces,
        and(eq(workspaces.id, workspaceMembers.workspaceId), isNull(workspaces.deletedAt)),
      )
      .where(eq(workspaceMembers.userId, userId))
      .orderBy(asc(workspaces.name));
  }

  async groups(userId: UserId) {
    const joinedGroups = await this.db
      .select({ groupId: userGroups.id, name: userGroups.name, since: userGroupMembers.createdAt })
      .from(userGroupMembers)
      .innerJoin(userGroups, eq(userGroups.id, userGroupMembers.groupId))
      .where(eq(userGroupMembers.userId, userId))
      .orderBy(asc(userGroups.name));
    if (joinedGroups.length === 0) return [];

    const groupWorkspaces = await this.db
      .select({
        groupId: workspaceGroupAccess.groupId,
        workspaceId: workspaces.id,
        name: workspaces.name,
        role: workspaceGroupAccess.role,
      })
      .from(workspaceGroupAccess)
      .innerJoin(
        workspaces,
        and(eq(workspaces.id, workspaceGroupAccess.workspaceId), isNull(workspaces.deletedAt)),
      )
      .where(
        inArray(
          workspaceGroupAccess.groupId,
          joinedGroups.map((group) => group.groupId),
        ),
      );

    return joinedGroups.map((group) => ({
      ...group,
      workspaces: groupWorkspaces
        .filter((entry) => entry.groupId === group.groupId)
        .map(({ workspaceId, name, role }) => ({ workspaceId, name, role })),
    }));
  }

  comments(userId: UserId) {
    return this.db
      .select({
        id: comments.id,
        boardId: comments.boardId,
        boardTitle: boards.title,
        elementId: comments.elementId,
        parentCommentId: comments.parentCommentId,
        body: comments.richText,
        resolvedAt: comments.resolvedAt,
        createdAt: comments.createdAt,
        updatedAt: comments.updatedAt,
      })
      .from(comments)
      .innerJoin(boards, eq(boards.id, comments.boardId))
      .where(eq(comments.authorId, userId))
      .orderBy(asc(comments.createdAt), asc(comments.id));
  }

  async ownedWorkspaces(userId: UserId) {
    const rows = await this.db
      .select({ id: workspaces.id, name: workspaces.name })
      .from(workspaceMembers)
      .innerJoin(
        workspaces,
        and(eq(workspaces.id, workspaceMembers.workspaceId), isNull(workspaces.deletedAt)),
      )
      .where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.role, 'owner')))
      .orderBy(asc(workspaces.name));
    return rows.map((row) => ({ ...row, id: row.id as WorkspaceId }));
  }

  boards(workspaceId: WorkspaceId) {
    return this.db
      .select({
        id: boards.id,
        parentBoardId: boards.parentBoardId,
        title: boards.title,
        icon: boards.icon,
        iconColor: boards.iconColor,
        tags: boards.tags,
        createdAt: boards.createdAt,
        updatedAt: boards.updatedAt,
      })
      .from(boards)
      .where(and(eq(boards.workspaceId, workspaceId), isNull(boards.deletedAt)))
      .orderBy(asc(boards.createdAt), asc(boards.id));
  }

  elements(boardId: string) {
    return this.db
      .select({
        id: boardElements.id,
        type: boardElements.type,
        parentElementId: boardElements.parentElementId,
        x: boardElements.x,
        y: boardElements.y,
        width: boardElements.width,
        height: boardElements.height,
        rotation: boardElements.rotation,
        zIndex: boardElements.zIndex,
        locked: boardElements.locked,
        linkedBoardId: boardElements.linkedBoardId,
        tags: boardElements.tags,
        data: boardElements.data,
        createdAt: boardElements.createdAt,
        updatedAt: boardElements.updatedAt,
      })
      .from(boardElements)
      .where(and(eq(boardElements.boardId, boardId), isNull(boardElements.deletedAt)))
      .orderBy(asc(boardElements.zIndex), asc(boardElements.id));
  }

  uploads(userId: UserId) {
    return this.db
      .select({
        id: assets.id,
        workspaceId: workspaces.id,
        workspaceName: workspaces.name,
        storageKey: assets.storageKey,
        mimeType: assets.mimeType,
        originalFilename: assets.originalFilename,
        createdAt: assets.createdAt,
      })
      .from(assets)
      .innerJoin(
        workspaces,
        and(eq(workspaces.id, assets.workspaceId), isNull(workspaces.deletedAt)),
      )
      .where(eq(assets.createdBy, userId))
      .orderBy(asc(workspaces.name), asc(workspaces.id), asc(assets.createdAt), asc(assets.id));
  }

  async findDueForAnonymisation(now: Date): Promise<UserId[]> {
    const rows = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(lte(users.deletionDueAt, now), isNull(users.deletedAt)));
    return rows.map((row) => row.id as UserId);
  }

  async anonymise(userId: UserId): Promise<void> {
    await this.db.transaction(async (transaction) => {
      await transaction
        .update(users)
        .set({
          email: formerMemberEmail(userId),
          displayName: FORMER_MEMBER_NAME,
          firstName: null,
          lastName: null,
          avatarVersion: null,
          passwordHash: null,
          oidcSubject: null,
          palette: null,
          timeZone: null,
          digestSentAt: null,
          isActive: false,
          deletionDueAt: null,
          deletedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, userId), isNull(users.deletedAt)));

      // A sole owner stays, anonymised: another owner may have left while the account waited.
      await transaction.delete(workspaceMembers).where(
        and(
          eq(workspaceMembers.userId, userId),
          // Spelled out: an unqualified column would resolve to the subquery's own.
          sql`not (workspace_members.role = 'owner' and (select count(*) from workspace_members others where others.workspace_id = workspace_members.workspace_id and others.role = 'owner') = 1)`,
        ),
      );
      await transaction.delete(userGroupMembers).where(eq(userGroupMembers.userId, userId));
      await transaction.delete(apiKeys).where(eq(apiKeys.userId, userId));
      await transaction.delete(notifications).where(eq(notifications.userId, userId));
      await transaction
        .delete(notificationPreferences)
        .where(eq(notificationPreferences.userId, userId));
      await transaction.delete(userFavorites).where(eq(userFavorites.userId, userId));
      await transaction.delete(boardAccess).where(eq(boardAccess.userId, userId));
      await transaction.delete(mentions).where(eq(mentions.mentionedUserId, userId));

      // A mention stores the name it was written with, so mentioning comments are rewritten.
      const mentionPattern = JSON.stringify({
        content: [{ content: [{ type: 'mention', attrs: { id: userId } }] }],
      });
      const mentioningComments = await transaction
        .select({ id: comments.id, body: comments.richText })
        .from(comments)
        .where(sql`${comments.richText} @> ${mentionPattern}::jsonb`);
      for (const comment of mentioningComments) {
        await transaction
          .update(comments)
          .set({ richText: anonymiseMentions(comment.body, userId) })
          .where(eq(comments.id, comment.id));
      }
    });
  }
}

export const anonymiseMentions = (body: CommentBody, userId: string): CommentBody => ({
  ...body,
  content: body.content.map((paragraph) => ({
    ...paragraph,
    content: paragraph.content?.map((node) =>
      node.type === 'mention' && node.attrs.id === userId
        ? { ...node, attrs: { ...node.attrs, label: FORMER_MEMBER_NAME } }
        : node,
    ),
  })),
});
