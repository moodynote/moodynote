import {
  boardIdSchema,
  cardPurgeSchema,
  workspaceIdSchema,
  type CardPurge,
  type TrashedBoard,
  type TrashedCard,
  type TrashedWorkspace,
} from '@moodynote/shared-types';
import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireGlobalRole } from '../../common/decorators/auth.decorators';
import { RequireWorkspaceRole } from '../../common/decorators/workspace.decorators';
import { BoardNotFoundError, WorkspaceNotFoundError } from '../../common/errors/app-error';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import { TrashService } from './trash.service';

const parseWorkspace = (value: string) => {
  const parsed = workspaceIdSchema.safeParse(value);
  if (!parsed.success) throw new WorkspaceNotFoundError();
  return parsed.data;
};

const parseBoard = (value: string) => {
  const parsed = boardIdSchema.safeParse(value);
  if (!parsed.success) throw new BoardNotFoundError(value);
  return parsed.data;
};

// Under the workspace path because the role guard cannot find a board that is in the trash.
@ApiTags('trash')
@Controller('workspaces/:workspaceId/trash/boards')
export class WorkspaceTrashController {
  constructor(private readonly trash: TrashService) {}

  @Get()
  @RequireWorkspaceRole('editor')
  @ApiOperation({ summary: "The workspace's boards in the trash, newest first" })
  list(@Param('workspaceId') workspaceId: string): Promise<TrashedBoard[]> {
    return this.trash.boards(parseWorkspace(workspaceId));
  }

  @Post(':boardId/restore')
  @RequireWorkspaceRole('editor')
  @HttpCode(204)
  @ApiOperation({ summary: 'Bring a board back, with the boards deleted along with it' })
  restore(@Param('workspaceId') workspaceId: string, @Param('boardId') boardId: string) {
    return this.trash.restoreBoard(parseWorkspace(workspaceId), parseBoard(boardId));
  }

  @Delete(':boardId')
  @RequireWorkspaceRole('owner')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a board in the trash for good, with every board below it' })
  purge(@Param('workspaceId') workspaceId: string, @Param('boardId') boardId: string) {
    return this.trash.purgeBoard(parseWorkspace(workspaceId), parseBoard(boardId));
  }
}

@ApiTags('trash')
@Controller('boards/:boardId/trash')
export class BoardTrashController {
  constructor(private readonly trash: TrashService) {}

  @Get()
  @RequireWorkspaceRole('editor')
  @ApiOperation({ summary: "The board's cards in the trash, the latest deleted first" })
  list(@Param('boardId') boardId: string): Promise<TrashedCard[]> {
    return this.trash.cards(parseBoard(boardId));
  }

  @Post('purge')
  @RequireWorkspaceRole('owner')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete cards in the trash for good, with their comments' })
  async purge(
    @Param('boardId') boardId: string,
    @Body(new ZodBody(cardPurgeSchema)) body: CardPurge,
  ): Promise<void> {
    await this.trash.purgeCards(parseBoard(boardId), body.ids);
  }
}

@ApiTags('trash')
@Controller('admin/trash/workspaces')
@RequireGlobalRole('owner')
export class AdminTrashController {
  constructor(private readonly trash: TrashService) {}

  @Get()
  @ApiOperation({ summary: 'The workspaces in the trash, newest first' })
  list(): Promise<TrashedWorkspace[]> {
    return this.trash.workspacesInTrash();
  }

  @Post(':workspaceId/restore')
  @HttpCode(204)
  @ApiOperation({ summary: 'Bring a workspace back' })
  restore(@Param('workspaceId') workspaceId: string) {
    return this.trash.restoreWorkspace(parseWorkspace(workspaceId));
  }

  @Delete(':workspaceId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a workspace in the trash for good, with everything in it' })
  purge(@Param('workspaceId') workspaceId: string) {
    return this.trash.purgeWorkspace(parseWorkspace(workspaceId));
  }
}
