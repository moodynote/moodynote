import {
  hasWorkspaceRole,
  type Asset,
  newShareLinkId,
  type AssetId,
  type BoardId,
  type GlobalRole,
  type ShareLink,
  type ShareLinkCreate,
  type ShareLinkId,
  type SharedBoard,
  type SharedBoardGate,
  type UserId,
  type WorkspaceId,
  type WorkspaceRole,
  type WorkspaceShareLink,
} from '@moodynote/shared-types';
import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  AssetNotFoundError,
  BoardNotFoundError,
  RateLimitedError,
  ShareLinkNotFoundError,
  ShareLinkNotRevocableError,
  ShareLinkPasswordError,
  TokenInvalidError,
} from '../../common/errors/app-error';
import { RateLimitService } from '../../common/rate-limit/rate-limit.service';
import { AssetService, type AssetContent } from '../asset/asset.service';
import { VideoService } from '../asset/video.service';
import { PasswordService } from '../auth/password.service';
import { TokenService } from '../auth/token.service';
import { BoardRepository } from '../board/board.repository';
import { ShareRepository, type ShareLinkListing } from './share.repository';
import { AuditService } from '../audit/audit.service';

export type ShareActor = { id: UserId; role: WorkspaceRole; globalRole: GlobalRole };

const WRONG_PASSWORD_LIMIT = { limit: 10, windowSeconds: 900 };

const isRevocableBy = (link: ShareLinkListing, actor: ShareActor): boolean =>
  link.createdBy === actor.id ||
  hasWorkspaceRole(actor.role, 'owner') ||
  actor.globalRole === 'super_admin' ||
  actor.globalRole === 'owner';

const toShareLink = (link: ShareLinkListing, actor: ShareActor): ShareLink => ({
  id: link.id as ShareLinkId,
  boardId: link.boardId as BoardId,
  token: link.token,
  hasPassword: link.passwordHash !== null,
  expiresAt: link.expiresAt?.toISOString() ?? null,
  createdBy:
    link.createdBy === null || link.creatorName === null
      ? null
      : { id: link.createdBy as UserId, name: link.creatorName },
  createdAt: link.createdAt.toISOString(),
  revocable: isRevocableBy(link, actor),
});

@Injectable()
export class ShareService {
  constructor(
    private readonly links: ShareRepository,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly limiter: RateLimitService,
    private readonly boards: BoardRepository,
    private readonly assets: AssetService,
    private readonly videos: VideoService,
    private readonly audit: AuditService,
  ) {}

  async create(boardId: BoardId, actor: ShareActor, input: ShareLinkCreate): Promise<ShareLink> {
    if ((await this.boards.findById(boardId)) === null) throw new BoardNotFoundError(boardId);
    const id = newShareLinkId();
    await this.links.insert({
      id,
      boardId,
      token: randomBytes(32).toString('base64url'),
      passwordHash: input.password === null ? null : await this.passwords.hash(input.password),
      expiresAt: input.expiresAt === null ? null : new Date(input.expiresAt),
      createdBy: actor.id,
    });
    const made = await this.links.findLiveById(id, new Date());
    if (made === null) throw new ShareLinkNotFoundError();
    await this.audit.record('share.created', {
      targetType: 'share',
      targetId: id,
      metadata: {
        boardId,
        password: input.password !== null,
        expiresAt: input.expiresAt,
      },
    });
    return toShareLink(made, actor);
  }

  async listForBoard(boardId: BoardId, actor: ShareActor): Promise<ShareLink[]> {
    return (await this.links.listLive(boardId, new Date())).map((link) => toShareLink(link, actor));
  }

  async listForWorkspace(
    workspaceId: WorkspaceId,
    actor: ShareActor,
  ): Promise<WorkspaceShareLink[]> {
    return (await this.links.listLiveInWorkspace(workspaceId, new Date())).map((link) => ({
      ...toShareLink(link, actor),
      boardTitle: link.boardTitle,
    }));
  }

  async revoke(boardId: BoardId, id: ShareLinkId, actor: ShareActor): Promise<void> {
    const now = new Date();
    const link = await this.links.findLiveById(id, now);
    if (link?.boardId !== boardId) throw new ShareLinkNotFoundError();
    if (!isRevocableBy(link, actor)) throw new ShareLinkNotRevocableError();
    await this.links.revoke(id, now);
    await this.audit.record('share.revoked', {
      targetType: 'share',
      targetId: id,
      metadata: { boardId },
    });
  }

  async gate(token: string): Promise<SharedBoardGate> {
    const link = await this.requireLiveLink(token);
    return { needsPassword: link.passwordHash !== null };
  }

  async open(token: string, password: string | null): Promise<string> {
    const link = await this.requireLiveLink(token);
    if (link.passwordHash !== null) {
      // Counted per link, not per address, so spreading guesses across addresses does not help.
      const bucket = `share:password:${link.id}`;
      const verdict = await this.limiter.peek(bucket, WRONG_PASSWORD_LIMIT);
      if (!verdict.isAllowed) throw new RateLimitedError(verdict.retryAfterSeconds);
      const isPasswordRight =
        password !== null && (await this.passwords.verify(link.passwordHash, password));
      if (!isPasswordRight) {
        await this.limiter.penalise(bucket, WRONG_PASSWORD_LIMIT);
        throw new ShareLinkPasswordError();
      }
      await this.limiter.forgive(bucket);
    }
    return this.tokens.signShareToken({ link: link.id });
  }

  async board(token: string, session: string | undefined): Promise<SharedBoard> {
    const link = await this.requireOpenedLink(token, session);
    return { boardId: link.boardId as BoardId, title: link.boardTitle };
  }

  async document(token: string, session: string | undefined): Promise<Uint8Array> {
    const link = await this.requireOpenedLink(token, session);
    const stored = await this.boards.findDocument(link.boardId as BoardId);
    if (stored === null) throw new ShareLinkNotFoundError();
    return stored.state;
  }

  async asset(
    token: string,
    session: string | undefined,
    assetId: AssetId,
    wantedWidth: number | undefined,
    range: { start: number; end?: number } | undefined,
  ): Promise<AssetContent> {
    const link = await this.requireOpenedLink(token, session);
    if (!(await this.links.showsAsset(link.boardId as BoardId, assetId))) {
      throw new AssetNotFoundError(assetId);
    }
    return this.assets.content(assetId, wantedWidth, range);
  }

  async assetInfo(token: string, session: string | undefined, assetId: AssetId): Promise<Asset> {
    const link = await this.requireOpenedLink(token, session);
    if (!(await this.links.showsAsset(link.boardId as BoardId, assetId))) {
      throw new AssetNotFoundError(assetId);
    }
    return this.videos.get(assetId);
  }

  private async requireLiveLink(token: string): Promise<ShareLinkListing> {
    const link = await this.links.findLiveByToken(token, new Date());
    if (link === null) throw new ShareLinkNotFoundError();
    return link;
  }

  // Checked against the live link on every read, so a revoked link refuses any cookie at once.
  private async requireOpenedLink(
    token: string,
    session: string | undefined,
  ): Promise<ShareLinkListing> {
    const link = await this.requireLiveLink(token);
    if (session === undefined) throw new TokenInvalidError();
    if (this.tokens.verifyShareToken(session).link !== link.id) throw new TokenInvalidError();
    return link;
  }
}
