import {
  boardVersionCreateQuerySchema,
  boardVersionIdSchema,
  boardVersionUpdateSchema,
  type BoardVersion,
  type BoardVersionId,
  type BoardVersionList,
  type BoardVersionUpdate,
  type EffectiveAccess,
} from '@moodynote/shared-types';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser as Claims } from '../../common/decorators/auth.decorators';
import {
  RequireWorkspaceRole,
  WorkspaceAccess,
} from '../../common/decorators/workspace.decorators';
import { VersionNotFoundError } from '../../common/errors/app-error';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import type { AccessTokenClaims } from '../auth/token.service';
import { parseBoardId } from '../board/parse-board-id';
import { VersionService, type VersionActor } from './version.service';

const actorOf = (claims: AccessTokenClaims, access: EffectiveAccess): VersionActor => ({
  id: claims.sub,
  role: access.role,
  globalRole: claims.gr,
});

@ApiTags('versions')
@Controller('boards/:boardId/versions')
export class VersionController {
  constructor(private readonly versions: VersionService) {}

  @Get()
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'The versions of a board, newest first' })
  async list(@Param('boardId') boardId: string): Promise<BoardVersionList> {
    return { versions: await this.versions.list(parseBoardId(boardId)) };
  }

  @Post()
  @RequireWorkspaceRole('editor')
  @ApiOperation({ summary: 'Save the board as it is now, with a name if given' })
  save(
    @Claims() claims: AccessTokenClaims,
    @Param('boardId') boardId: string,
    @Query() query: Record<string, string>,
    @Req() request: Request,
  ): Promise<BoardVersion> {
    const state: unknown = request.body;
    if (!Buffer.isBuffer(state) || state.length === 0) {
      throw new BadRequestException('The body is the board state, as application/octet-stream');
    }
    const { label } = boardVersionCreateQuerySchema.parse(query);
    return this.versions.save(parseBoardId(boardId), state, label ?? null, claims.sub);
  }

  @Get(':versionId/state')
  @RequireWorkspaceRole('viewer')
  @Header('Content-Type', 'application/octet-stream')
  @Header('Cache-Control', 'private, max-age=31536000, immutable')
  @ApiOperation({ summary: 'A version of the board, as a Yjs update' })
  async state(
    @Param('boardId') boardId: string,
    @Param('versionId') versionId: string,
  ): Promise<StreamableFile> {
    return new StreamableFile(
      await this.versions.state(parseBoardId(boardId), parseVersionId(versionId)),
    );
  }

  @Patch(':versionId')
  @RequireWorkspaceRole('editor')
  @ApiOperation({ summary: 'Name a version, which keeps one taken by itself' })
  rename(
    @Claims() claims: AccessTokenClaims,
    @WorkspaceAccess() access: EffectiveAccess,
    @Param('boardId') boardId: string,
    @Param('versionId') versionId: string,
    @Body(new ZodBody(boardVersionUpdateSchema)) body: BoardVersionUpdate,
  ): Promise<BoardVersion> {
    return this.versions.rename(
      parseBoardId(boardId),
      actorOf(claims, access),
      parseVersionId(versionId),
      body.label,
    );
  }

  @Delete(':versionId')
  @RequireWorkspaceRole('editor')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a version kept by hand, as its keeper or an owner' })
  remove(
    @Claims() claims: AccessTokenClaims,
    @WorkspaceAccess() access: EffectiveAccess,
    @Param('boardId') boardId: string,
    @Param('versionId') versionId: string,
  ): Promise<void> {
    return this.versions.remove(
      parseBoardId(boardId),
      actorOf(claims, access),
      parseVersionId(versionId),
    );
  }
}

const parseVersionId = (value: string): BoardVersionId => {
  const parsed = boardVersionIdSchema.safeParse(value);
  if (!parsed.success) throw new VersionNotFoundError(value);
  return parsed.data;
};
