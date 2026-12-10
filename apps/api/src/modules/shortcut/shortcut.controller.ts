import { workspaceIdSchema, type Shortcuts, type WorkspaceId } from '@moodynote/shared-types';
import { Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser as Claims } from '../../common/decorators/auth.decorators';
import { RequireWorkspaceRole } from '../../common/decorators/workspace.decorators';
import { WorkspaceNotFoundError } from '../../common/errors/app-error';
import type { AccessTokenClaims } from '../auth/token.service';
import { parseBoardId } from '../board/parse-board-id';
import { ShortcutService } from './shortcut.service';

@ApiTags('shortcuts')
@Controller()
export class ShortcutController {
  constructor(private readonly shortcuts: ShortcutService) {}

  @Get('me/shortcuts')
  @ApiOperation({ summary: 'Your favourite boards and workspaces, and the boards you opened last' })
  list(@Claims() claims: AccessTokenClaims): Promise<Shortcuts> {
    return this.shortcuts.list(claims.sub, claims.gr);
  }

  @Post('boards/:boardId/opened')
  @RequireWorkspaceRole('viewer')
  @HttpCode(204)
  @ApiOperation({ summary: 'Record that you opened this board, for your recents' })
  opened(@Claims() claims: AccessTokenClaims, @Param('boardId') boardId: string): Promise<void> {
    return this.shortcuts.markOpened(claims.sub, parseBoardId(boardId));
  }

  @Put('boards/:boardId/favorite')
  @RequireWorkspaceRole('viewer')
  @HttpCode(204)
  @ApiOperation({ summary: 'Star a board' })
  favoriteBoard(
    @Claims() claims: AccessTokenClaims,
    @Param('boardId') boardId: string,
  ): Promise<void> {
    return this.shortcuts.setBoardFavorite(claims.sub, parseBoardId(boardId), true);
  }

  @Delete('boards/:boardId/favorite')
  @RequireWorkspaceRole('viewer')
  @HttpCode(204)
  @ApiOperation({ summary: 'Unstar a board' })
  unfavoriteBoard(
    @Claims() claims: AccessTokenClaims,
    @Param('boardId') boardId: string,
  ): Promise<void> {
    return this.shortcuts.setBoardFavorite(claims.sub, parseBoardId(boardId), false);
  }

  @Put('workspaces/:workspaceId/favorite')
  @RequireWorkspaceRole('viewer')
  @HttpCode(204)
  @ApiOperation({ summary: 'Star a workspace' })
  favoriteWorkspace(
    @Claims() claims: AccessTokenClaims,
    @Param('workspaceId') workspaceId: string,
  ): Promise<void> {
    return this.shortcuts.setWorkspaceFavorite(claims.sub, parseWorkspaceId(workspaceId), true);
  }

  @Delete('workspaces/:workspaceId/favorite')
  @RequireWorkspaceRole('viewer')
  @HttpCode(204)
  @ApiOperation({ summary: 'Unstar a workspace' })
  unfavoriteWorkspace(
    @Claims() claims: AccessTokenClaims,
    @Param('workspaceId') workspaceId: string,
  ): Promise<void> {
    return this.shortcuts.setWorkspaceFavorite(claims.sub, parseWorkspaceId(workspaceId), false);
  }
}

const parseWorkspaceId = (value: string): WorkspaceId => {
  const parsed = workspaceIdSchema.safeParse(value);
  if (!parsed.success) throw new WorkspaceNotFoundError(value);
  return parsed.data;
};
