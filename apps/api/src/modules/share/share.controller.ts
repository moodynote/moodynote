import {
  assetIdSchema,
  assetReadQuerySchema,
  shareLinkCreateSchema,
  shareLinkIdSchema,
  sharedBoardOpenSchema,
  shareTokenSchema,
  workspaceIdSchema,
  type Asset,
  type EffectiveAccess,
  type ShareLink,
  type ShareLinkCreate,
  type SharedBoard,
  type SharedBoardGate,
  type SharedBoardOpen,
  type WorkspaceShareLink,
} from '@moodynote/shared-types';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser as Claims, Public } from '../../common/decorators/auth.decorators';
import {
  RequireWorkspaceRole,
  WorkspaceAccess,
} from '../../common/decorators/workspace.decorators';
import {
  AssetNotFoundError,
  ShareLinkNotFoundError,
  WorkspaceNotFoundError,
} from '../../common/errors/app-error';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorator';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { sendAsset } from '../asset/asset-response';
import { parseRange } from '../asset/asset.controller';
import type { AccessTokenClaims } from '../auth/token.service';
import { parseBoardId } from '../board/parse-board-id';
import { SHARE_COOKIE_NAME, setShareCookie } from './share-cookie';
import { ShareService, type ShareActor } from './share.service';

const actorOf = (claims: AccessTokenClaims, access: EffectiveAccess): ShareActor => ({
  id: claims.sub,
  role: access.role,
  globalRole: claims.gr,
});

const linkIdOf = (value: string) => {
  const parsed = shareLinkIdSchema.safeParse(value);
  if (!parsed.success) throw new ShareLinkNotFoundError();
  return parsed.data;
};

const tokenOf = (value: string): string => {
  if (!shareTokenSchema.safeParse(value).success) throw new ShareLinkNotFoundError();
  return value;
};

const sessionOf = (request: Request): string | undefined => {
  const cookies = request.cookies as Record<string, unknown> | undefined;
  const session = cookies?.[SHARE_COOKIE_NAME];
  return typeof session === 'string' ? session : undefined;
};

const OPEN_RATE_LIMIT = { address: { limit: 30, windowSeconds: 300 } };

@ApiTags('shares')
@Controller('boards/:boardId/shares')
export class BoardShareController {
  constructor(private readonly shares: ShareService) {}

  @Post()
  @RequireWorkspaceRole('editor')
  @ApiOperation({ summary: 'Make a link that shows this board' })
  create(
    @Param('boardId') boardId: string,
    @Body(new ZodBody(shareLinkCreateSchema)) body: ShareLinkCreate,
    @Claims() claims: AccessTokenClaims,
    @WorkspaceAccess() access: EffectiveAccess,
  ): Promise<ShareLink> {
    return this.shares.create(parseBoardId(boardId), actorOf(claims, access), body);
  }

  @Get()
  @RequireWorkspaceRole('editor')
  @ApiOperation({ summary: "The board's live links, newest first" })
  list(
    @Param('boardId') boardId: string,
    @Claims() claims: AccessTokenClaims,
    @WorkspaceAccess() access: EffectiveAccess,
  ): Promise<ShareLink[]> {
    return this.shares.listForBoard(parseBoardId(boardId), actorOf(claims, access));
  }

  @Delete(':shareId')
  @RequireWorkspaceRole('editor')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke a link' })
  revoke(
    @Param('boardId') boardId: string,
    @Param('shareId') shareId: string,
    @Claims() claims: AccessTokenClaims,
    @WorkspaceAccess() access: EffectiveAccess,
  ): Promise<void> {
    return this.shares.revoke(parseBoardId(boardId), linkIdOf(shareId), actorOf(claims, access));
  }
}

@ApiTags('shares')
@Controller('workspaces/:workspaceId/shares')
export class WorkspaceShareController {
  constructor(private readonly shares: ShareService) {}

  @Get()
  @RequireWorkspaceRole('editor')
  @ApiOperation({ summary: "The workspace's live links, newest first" })
  list(
    @Param('workspaceId') workspaceId: string,
    @Claims() claims: AccessTokenClaims,
    @WorkspaceAccess() access: EffectiveAccess,
  ): Promise<WorkspaceShareLink[]> {
    const parsed = workspaceIdSchema.safeParse(workspaceId);
    if (!parsed.success) throw new WorkspaceNotFoundError();
    return this.shares.listForWorkspace(parsed.data, actorOf(claims, access));
  }
}

@ApiTags('shares')
@Public()
@Controller('public/shares/:token')
export class PublicShareController {
  constructor(
    private readonly shares: ShareService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Whether a link asks for a password' })
  gate(@Param('token') token: string): Promise<SharedBoardGate> {
    return this.shares.gate(tokenOf(token));
  }

  @Post('open')
  @RateLimit(OPEN_RATE_LIMIT)
  @HttpCode(204)
  @ApiOperation({ summary: 'Open a link, with its password when it asks for one' })
  async open(
    @Param('token') token: string,
    @Body(new ZodBody(sharedBoardOpenSchema)) body: SharedBoardOpen,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const parsed = tokenOf(token);
    const session = await this.shares.open(parsed, body.password);
    setShareCookie(response, parsed, session, this.env.PUBLIC_URL);
  }

  @Get('board')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The shared board: its title' })
  board(@Param('token') token: string, @Req() request: Request): Promise<SharedBoard> {
    return this.shares.board(tokenOf(token), sessionOf(request));
  }

  @Get('doc')
  @Header('Content-Type', 'application/octet-stream')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The shared board as it was last stored, as a Yjs update' })
  async document(@Param('token') token: string, @Req() request: Request): Promise<StreamableFile> {
    return new StreamableFile(await this.shares.document(tokenOf(token), sessionOf(request)));
  }

  @Get('assets/:assetId/info')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'A video the shared board shows, as a record, while it is converted' })
  assetInfo(
    @Param('token') token: string,
    @Param('assetId') assetId: string,
    @Req() request: Request,
  ): Promise<Asset> {
    const parsed = assetIdSchema.safeParse(assetId);
    if (!parsed.success) throw new AssetNotFoundError();
    return this.shares.assetInfo(tokenOf(token), sessionOf(request), parsed.data);
  }

  @Get('assets/:assetId')
  @ApiOperation({ summary: 'A picture, file or video the shared board shows' })
  async asset(
    @Param('token') token: string,
    @Param('assetId') assetId: string,
    @Query() query: Record<string, string>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Headers('range') rangeHeader?: string,
  ): Promise<StreamableFile> {
    const parsed = assetIdSchema.safeParse(assetId);
    if (!parsed.success) throw new AssetNotFoundError();
    const { w: width, name } = assetReadQuerySchema.parse(query);
    const content = await this.shares.asset(
      tokenOf(token),
      sessionOf(request),
      parsed.data,
      width,
      width === undefined ? parseRange(rangeHeader) : undefined,
    );
    return sendAsset(response, content, { w: width, name });
  }
}
