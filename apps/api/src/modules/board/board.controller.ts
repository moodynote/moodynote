import {
  boardCreateSchema,
  boardUpdateSchema,
  thumbnailThemeSchema,
  workspaceIdSchema,
  type Board,
  type BoardBreadcrumbEntry,
  type BoardCard,
  type BoardCreate,
  type BoardDeletionImpact,
  type BoardAccess,
  type BoardUpdate,
  type EffectiveAccess,
} from '@moodynote/shared-types';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  RequireWorkspaceRole,
  WorkspaceAccess,
} from '../../common/decorators/workspace.decorators';
import {
  AssetNotFoundError,
  UploadTooLargeError,
  WorkspaceNotFoundError,
} from '../../common/errors/app-error';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import { UserRateLimit } from '../../common/rate-limit/user-rate-limit';
import { BoardThumbnailService } from './board-thumbnail.service';
import { BoardService } from './board.service';
import { parseBoardId } from './parse-board-id';

const PICTURE_LIMIT = { limit: 120, windowSeconds: 600 };

@ApiTags('boards')
@Controller('boards')
export class BoardController {
  constructor(
    private readonly boards: BoardService,
    private readonly thumbnails: BoardThumbnailService,
  ) {}

  @Post()
  @RequireWorkspaceRole('editor')
  @ApiOperation({ summary: 'Create a board, optionally as the target of a Container' })
  create(@Body(new ZodBody(boardCreateSchema)) body: BoardCreate): Promise<Board> {
    return this.boards.create(body);
  }

  @Get()
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'Every board in a workspace, the whole tree flat' })
  list(@Query('workspaceId') workspaceId: string): Promise<Board[]> {
    const parsed = workspaceIdSchema.safeParse(workspaceId);
    if (!parsed.success) throw new WorkspaceNotFoundError();
    return this.boards.listByWorkspace(parsed.data);
  }

  @Get(':boardId')
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'One board' })
  findOne(@Param('boardId') boardId: string): Promise<Board> {
    return this.boards.findById(parseBoardId(boardId));
  }

  @Patch(':boardId')
  @RequireWorkspaceRole('editor')
  @ApiOperation({ summary: 'Rename a board, or change its icon or its tint' })
  update(
    @Param('boardId') boardId: string,
    @Body(new ZodBody(boardUpdateSchema)) body: BoardUpdate,
  ): Promise<Board> {
    const id = parseBoardId(boardId);
    return body.title === undefined &&
      body.icon === undefined &&
      body.iconColor === undefined &&
      body.tags === undefined
      ? this.boards.findById(id)
      : this.boards.update(id, body);
  }

  @Put(':boardId/thumbnail/:theme')
  @RequireWorkspaceRole('editor')
  @UserRateLimit(PICTURE_LIMIT)
  @HttpCode(204)
  @ApiOperation({ summary: "Replace one of the board's pictures" })
  async storeThumbnail(
    @Param('boardId') boardId: string,
    @Param('theme') theme: string,
    @Req() request: Request,
  ): Promise<void> {
    const parsedTheme = thumbnailThemeSchema.safeParse(theme);
    if (!parsedTheme.success) throw new AssetNotFoundError();
    const bytes: unknown = request.body;
    if (!Buffer.isBuffer(bytes)) throw new UploadTooLargeError(0, 0);
    await this.thumbnails.store(parseBoardId(boardId), parsedTheme.data, bytes);
  }

  @Delete(':boardId/thumbnail')
  @RequireWorkspaceRole('editor')
  @HttpCode(204)
  @ApiOperation({ summary: "Forget the board's pictures, for a board with nothing on it" })
  clearThumbnail(@Param('boardId') boardId: string): Promise<void> {
    return this.thumbnails.clear(parseBoardId(boardId));
  }

  @Get(':boardId/breadcrumb')
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'Navigation path from the root board to this one' })
  breadcrumb(@Param('boardId') boardId: string): Promise<BoardBreadcrumbEntry[]> {
    return this.boards.breadcrumb(parseBoardId(boardId));
  }

  @Get(':boardId/cards')
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: "The board's cards as JSON, back to front; read only" })
  cards(@Param('boardId') boardId: string): Promise<BoardCard[]> {
    return this.boards.cards(parseBoardId(boardId));
  }

  @Get(':boardId/deletion-impact')
  @RequireWorkspaceRole('editor')
  @ApiOperation({ summary: 'What a delete would take with it, for the confirmation dialog' })
  deletionImpact(@Param('boardId') boardId: string): Promise<BoardDeletionImpact> {
    return this.boards.deletionImpact(parseBoardId(boardId));
  }

  @Delete(':boardId')
  @RequireWorkspaceRole('editor')
  @HttpCode(204)
  @ApiOperation({ summary: 'Soft delete a board and its whole subtree' })
  remove(@Param('boardId') boardId: string): Promise<void> {
    return this.boards.remove(parseBoardId(boardId));
  }

  @Get(':boardId/access')
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'The effective workspace role of the caller on this board' })
  async access(
    @WorkspaceAccess() access: EffectiveAccess,
    @Param('boardId') boardId: string,
  ): Promise<BoardAccess> {
    const board = await this.boards.findById(parseBoardId(boardId));
    return { ...access, workspaceId: board.workspaceId };
  }

  @Get(':boardId/doc')
  @RequireWorkspaceRole('viewer')
  @Header('Content-Type', 'application/octet-stream')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The board document as a Yjs update' })
  async loadDocument(
    @Param('boardId') boardId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { state, stateVector } = await this.boards.loadDocument(parseBoardId(boardId));
    response.setHeader('X-State-Vector', Buffer.from(stateVector).toString('base64'));
    // Nest serialises a returned Buffer as JSON; StreamableFile sends the bytes as they are.
    return new StreamableFile(state);
  }
}
