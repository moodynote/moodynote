import type { AssetId, BoardId, ShareLinkId, UserId, WorkspaceId } from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import { boardElements, boards, shareLinks, users, type ShareLinkRow } from '../../database/schema';

export type ShareLinkListing = ShareLinkRow & {
  creatorName: string | null;
  boardTitle: string;
  workspaceId: string;
};

const isLive = (now: Date) =>
  and(
    isNull(shareLinks.revokedAt),
    or(isNull(shareLinks.expiresAt), gt(shareLinks.expiresAt, now)),
    isNull(boards.deletedAt),
  );

@Injectable()
export class ShareRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async insert(row: {
    id: ShareLinkId;
    boardId: BoardId;
    token: string;
    passwordHash: string | null;
    expiresAt: Date | null;
    createdBy: UserId;
  }): Promise<void> {
    await this.db.insert(shareLinks).values(row);
  }

  private selectListing() {
    return this.db
      .select({
        link: shareLinks,
        creatorName: users.displayName,
        boardTitle: boards.title,
        workspaceId: boards.workspaceId,
      })
      .from(shareLinks)
      .innerJoin(boards, eq(boards.id, shareLinks.boardId))
      .leftJoin(users, eq(users.id, shareLinks.createdBy));
  }

  async listLive(boardId: BoardId, now: Date): Promise<ShareLinkListing[]> {
    const rows = await this.selectListing()
      .where(and(eq(shareLinks.boardId, boardId), isLive(now)))
      .orderBy(desc(shareLinks.createdAt));
    return rows.map(flatten);
  }

  async listLiveInWorkspace(workspaceId: WorkspaceId, now: Date): Promise<ShareLinkListing[]> {
    const rows = await this.selectListing()
      .where(and(eq(boards.workspaceId, workspaceId), isLive(now)))
      .orderBy(desc(shareLinks.createdAt));
    return rows.map(flatten);
  }

  async findLiveByToken(token: string, now: Date): Promise<ShareLinkListing | null> {
    const [row] = await this.selectListing()
      .where(and(eq(shareLinks.token, token), isLive(now)))
      .limit(1);
    return row === undefined ? null : flatten(row);
  }

  async findLiveById(id: ShareLinkId, now: Date): Promise<ShareLinkListing | null> {
    const [row] = await this.selectListing()
      .where(and(eq(shareLinks.id, id), isLive(now)))
      .limit(1);
    return row === undefined ? null : flatten(row);
  }

  async revoke(id: ShareLinkId, now: Date): Promise<boolean> {
    const revoked = await this.db
      .update(shareLinks)
      .set({ revokedAt: now })
      .where(and(eq(shareLinks.id, id), isNull(shareLinks.revokedAt)))
      .returning({ id: shareLinks.id });
    return revoked.length > 0;
  }

  async showsAsset(boardId: BoardId, assetId: AssetId): Promise<boolean> {
    const [row] = await this.db
      .select({ id: boardElements.id })
      .from(boardElements)
      .where(
        and(
          eq(boardElements.boardId, boardId),
          isNull(boardElements.deletedAt),
          sql`${assetId} in (
            ${boardElements.data}->>'assetId',
            ${boardElements.data}->>'thumbnailAssetId',
            ${boardElements.data}->>'imageAssetId',
            ${boardElements.data}->>'iconAssetId'
          )`,
        ),
      )
      .limit(1);
    return row !== undefined;
  }
}

const flatten = ({
  link,
  creatorName,
  boardTitle,
  workspaceId,
}: {
  link: ShareLinkRow;
  creatorName: string | null;
  boardTitle: string;
  workspaceId: string;
}): ShareLinkListing => ({ ...link, creatorName, boardTitle, workspaceId });
