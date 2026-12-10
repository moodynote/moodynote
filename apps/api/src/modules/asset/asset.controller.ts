import {
  assetIdSchema,
  assetImportRequestSchema,
  assetReadQuerySchema,
  assetUploadQuerySchema,
  boardIdSchema,
  fileUploadQuerySchema,
  thumbnailThemeSchema,
  MAX_VIDEO_BYTES,
  videoUploadQuerySchema,
  userIdSchema,
  workspaceIdSchema,
  type Asset,
  type AssetImportRequest,
} from '@moodynote/shared-types';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AllowAssetCookie, CurrentUser } from '../../common/decorators/auth.decorators';
import { UserRateLimit } from '../../common/rate-limit/user-rate-limit';
import { RequireWorkspaceRole } from '../../common/decorators/workspace.decorators';
import {
  AssetNotFoundError,
  UploadTooLargeError,
  WorkspaceNotFoundError,
} from '../../common/errors/app-error';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import type { AccessTokenClaims } from '../auth/token.service';
import { UserRepository } from '../user/user.repository';
import { AssetService } from './asset.service';
import { sendAsset } from './asset-response';
import { contentDisposition } from './content-disposition';
import { VideoService } from './video.service';
import { AvatarService } from './avatar.service';
import { BoardThumbnailService } from '../board/board-thumbnail.service';

const UPLOAD_LIMIT = { limit: 300, windowSeconds: 600 };
const VIDEO_LIMIT = { limit: 20, windowSeconds: 3600 };
const FETCH_LIMIT = { limit: 60, windowSeconds: 600 };

const setPictureHeaders = (response: Response, version: number): void => {
  response.setHeader('Content-Type', 'image/webp');
  response.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  response.setHeader('ETag', `"${String(version)}"`);
  response.setHeader('X-Content-Type-Options', 'nosniff');
};

@ApiTags('assets')
@Controller('assets')
export class AssetController {
  constructor(
    private readonly assets: AssetService,
    private readonly avatars: AvatarService,
    private readonly users: UserRepository,
    private readonly videos: VideoService,
    private readonly thumbnails: BoardThumbnailService,
  ) {}

  @Get('boards/:boardId/thumbnail/:theme')
  @AllowAssetCookie()
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: "One of a board's pictures" })
  async readThumbnail(
    @Param('boardId') boardId: string,
    @Param('theme') theme: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const parsedBoardId = boardIdSchema.safeParse(boardId);
    const parsedTheme = thumbnailThemeSchema.safeParse(theme);
    if (!parsedBoardId.success || !parsedTheme.success) throw new AssetNotFoundError();

    setPictureHeaders(response, await this.thumbnails.version(parsedBoardId.data));
    return new StreamableFile(await this.thumbnails.content(parsedBoardId.data, parsedTheme.data));
  }

  // The workspace is in the path because the role guard cannot find a deleted board.
  @Get('workspaces/:workspaceId/trash/boards/:boardId/thumbnail/:theme')
  @AllowAssetCookie()
  @RequireWorkspaceRole('editor')
  @ApiOperation({ summary: 'One of the pictures of a board in the trash' })
  async readTrashedThumbnail(
    @Param('workspaceId') workspaceId: string,
    @Param('boardId') boardId: string,
    @Param('theme') theme: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const parsedWorkspaceId = workspaceIdSchema.safeParse(workspaceId);
    const parsedBoardId = boardIdSchema.safeParse(boardId);
    const parsedTheme = thumbnailThemeSchema.safeParse(theme);
    if (!parsedWorkspaceId.success || !parsedBoardId.success || !parsedTheme.success) {
      throw new AssetNotFoundError();
    }

    setPictureHeaders(
      response,
      await this.thumbnails.versionInTrash(parsedWorkspaceId.data, parsedBoardId.data),
    );
    return new StreamableFile(await this.thumbnails.content(parsedBoardId.data, parsedTheme.data));
  }

  // No workspace role on purpose: every signed-in user may see any avatar.
  @Get('avatars/:userId')
  @AllowAssetCookie()
  @ApiOperation({ summary: "One user's picture" })
  async readAvatar(
    @Param('userId') userId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const parsed = userIdSchema.safeParse(userId);
    if (!parsed.success) throw new AssetNotFoundError();

    const user = await this.users.findById(parsed.data);
    if (user?.avatarVersion == null) throw new AssetNotFoundError();

    response.setHeader('Content-Type', 'image/webp');
    response.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    response.setHeader('ETag', `"${user.avatarVersion}"`);
    response.setHeader('X-Content-Type-Options', 'nosniff');

    return new StreamableFile(await this.avatars.content(parsed.data));
  }

  @Post()
  @RequireWorkspaceRole('editor')
  @UserRateLimit(UPLOAD_LIMIT)
  @ApiOperation({ summary: 'Store an image, or find it already stored' })
  upload(
    @Query('workspaceId') workspaceId: string,
    @Query() query: Record<string, string>,
    @Req() request: Request,
    @CurrentUser() claims: AccessTokenClaims,
  ): Promise<Asset> {
    const parsedWorkspaceId = workspaceIdSchema.safeParse(workspaceId);
    if (!parsedWorkspaceId.success) throw new WorkspaceNotFoundError();

    const bytes: unknown = request.body;
    // The raw body parser fills the body only for application/octet-stream.
    if (!Buffer.isBuffer(bytes)) throw new UploadTooLargeError(0, 0);

    const parsedQuery = assetUploadQuerySchema.parse(query);
    return this.assets.upload(parsedWorkspaceId.data, claims.sub, bytes, parsedQuery);
  }

  @Post('files')
  @RequireWorkspaceRole('editor')
  @UserRateLimit(UPLOAD_LIMIT)
  @ApiOperation({ summary: 'Store a file of any kind, or find it already stored' })
  uploadFile(
    @Query('workspaceId') workspaceId: string,
    @Query() query: Record<string, string>,
    @Req() request: Request,
    @CurrentUser() claims: AccessTokenClaims,
  ): Promise<Asset> {
    const parsedWorkspaceId = workspaceIdSchema.safeParse(workspaceId);
    if (!parsedWorkspaceId.success) throw new WorkspaceNotFoundError();

    const bytes: unknown = request.body;
    if (!Buffer.isBuffer(bytes)) throw new UploadTooLargeError(0, 0);

    const parsedQuery = fileUploadQuerySchema.parse(query);
    return this.assets.uploadFile(parsedWorkspaceId.data, claims.sub, bytes, parsedQuery);
  }

  @Post('videos')
  @RequireWorkspaceRole('editor')
  @UserRateLimit(VIDEO_LIMIT)
  @ApiOperation({ summary: 'Store a video and queue its conversion to MP4' })
  uploadVideo(
    @Query('workspaceId') workspaceId: string,
    @Query() query: Record<string, string>,
    @Req() request: Request,
    @CurrentUser() claims: AccessTokenClaims,
  ): Promise<Asset> {
    const parsedWorkspaceId = workspaceIdSchema.safeParse(workspaceId);
    if (!parsedWorkspaceId.success) throw new WorkspaceNotFoundError();

    const declaredLength = Number(request.headers['content-length']);
    if (
      !Number.isFinite(declaredLength) ||
      declaredLength <= 0 ||
      declaredLength > MAX_VIDEO_BYTES
    ) {
      throw new UploadTooLargeError(
        Number.isFinite(declaredLength) ? declaredLength : 0,
        MAX_VIDEO_BYTES,
      );
    }
    const { filename } = videoUploadQuerySchema.parse(query);
    return this.videos.upload(parsedWorkspaceId.data, claims.sub, request, filename);
  }

  @Get(':assetId/info')
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'One asset as a record, for a video being converted' })
  info(@Param('assetId') assetId: string): Promise<Asset> {
    const parsed = assetIdSchema.safeParse(assetId);
    if (!parsed.success) throw new AssetNotFoundError();
    return this.videos.get(parsed.data);
  }

  @Get(':assetId/original')
  @AllowAssetCookie()
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'The original of an uploaded video, to save' })
  async original(
    @Param('assetId') assetId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const parsed = assetIdSchema.safeParse(assetId);
    if (!parsed.success) throw new AssetNotFoundError();
    const { stream, filename } = await this.videos.original(parsed.data);
    response.setHeader('Content-Type', 'application/octet-stream');
    response.setHeader('Content-Disposition', contentDisposition('attachment', filename));
    response.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(stream);
  }

  @Post('from-url')
  @UserRateLimit(FETCH_LIMIT)
  @RequireWorkspaceRole('editor')
  @HttpCode(200)
  @ApiOperation({ summary: 'Store an image found at a URL, or find it already stored' })
  importFromUrl(
    @Body(new ZodBody(assetImportRequestSchema)) body: AssetImportRequest,
    @CurrentUser() claims: AccessTokenClaims,
  ): Promise<Asset> {
    return this.assets.importFromUrl(body.workspaceId, claims.sub, body.url);
  }

  @Get(':assetId')
  @AllowAssetCookie()
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'The bytes of one asset, at the narrowest rendition that fills ?w=' })
  async read(
    @Param('assetId') assetId: string,
    @Query() query: Record<string, string>,
    @Res({ passthrough: true }) response: Response,
    @Headers('range') rangeHeader?: string,
  ): Promise<StreamableFile> {
    const parsed = assetIdSchema.safeParse(assetId);
    if (!parsed.success) throw new AssetNotFoundError();

    const { w: width, name } = assetReadQuerySchema.parse(query);
    const content = await this.assets.content(
      parsed.data,
      width,
      width === undefined ? parseRange(rangeHeader) : undefined,
    );
    return sendAsset(response, content, { w: width, name });
  }
}

// A suffix range or several ranges give undefined, so the asset is answered whole.
export const parseRange = (
  header: string | undefined,
): { start: number; end?: number } | undefined => {
  const match = /^bytes=(\d+)-(\d*)$/.exec(header?.trim() ?? '');
  if (match === null) return undefined;
  const start = Number(match[1]);
  const end = match[2] === '' ? undefined : Number(match[2]);
  return end !== undefined && end < start ? undefined : { start, end };
};
