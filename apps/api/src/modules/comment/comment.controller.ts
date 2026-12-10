import {
  commentCreateSchema,
  commentIdSchema,
  commentUpdateSchema,
  type Comment,
  type CommentCreate,
  type CommentId,
  type CommentUpdate,
  type EffectiveAccess,
} from '@moodynote/shared-types';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import {
  RequireWorkspaceRole,
  WorkspaceAccess,
} from '../../common/decorators/workspace.decorators';
import { CommentNotFoundError } from '../../common/errors/app-error';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import type { AccessTokenClaims } from '../auth/token.service';
import { parseBoardId } from '../board/parse-board-id';
import { CommentService, type Actor } from './comment.service';

const parseCommentId = (value: string): CommentId => {
  const parsed = commentIdSchema.safeParse(value);
  if (!parsed.success) throw new CommentNotFoundError(value);
  return parsed.data;
};

const actorOf = (claims: AccessTokenClaims, access: EffectiveAccess): Actor => ({
  id: claims.sub,
  role: access.role,
});

@ApiTags('comments')
@Controller('boards/:boardId/comments')
export class CommentController {
  constructor(private readonly comments: CommentService) {}

  @Get()
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: "Every comment on a board's cards, oldest first" })
  list(@Param('boardId') boardId: string): Promise<Comment[]> {
    return this.comments.list(parseBoardId(boardId));
  }

  @Post()
  @RequireWorkspaceRole('commenter')
  @ApiOperation({ summary: 'Start a thread on a card, or reply to one' })
  create(
    @Param('boardId') boardId: string,
    @CurrentUser() claims: AccessTokenClaims,
    @Body(new ZodBody(commentCreateSchema)) body: CommentCreate,
  ): Promise<Comment> {
    return this.comments.create(parseBoardId(boardId), claims.sub, body);
  }

  @Patch(':commentId')
  @RequireWorkspaceRole('commenter')
  @ApiOperation({ summary: "Rewrite one's own comment" })
  edit(
    @Param('boardId') boardId: string,
    @Param('commentId') commentId: string,
    @CurrentUser() claims: AccessTokenClaims,
    @WorkspaceAccess() access: EffectiveAccess,
    @Body(new ZodBody(commentUpdateSchema)) body: CommentUpdate,
  ): Promise<Comment> {
    return this.comments.edit(
      parseBoardId(boardId),
      actorOf(claims, access),
      parseCommentId(commentId),
      body.body,
    );
  }

  @Delete(':commentId')
  @RequireWorkspaceRole('commenter')
  @HttpCode(204)
  @ApiOperation({ summary: "Remove one's own comment, or any as a workspace owner" })
  remove(
    @Param('boardId') boardId: string,
    @Param('commentId') commentId: string,
    @CurrentUser() claims: AccessTokenClaims,
    @WorkspaceAccess() access: EffectiveAccess,
  ): Promise<void> {
    return this.comments.remove(
      parseBoardId(boardId),
      actorOf(claims, access),
      parseCommentId(commentId),
    );
  }

  @Post(':commentId/resolve')
  @RequireWorkspaceRole('editor')
  @HttpCode(204)
  @ApiOperation({ summary: 'Resolve the thread a comment is in' })
  resolve(
    @Param('boardId') boardId: string,
    @Param('commentId') commentId: string,
    @CurrentUser() claims: AccessTokenClaims,
    @WorkspaceAccess() access: EffectiveAccess,
  ): Promise<void> {
    return this.comments.setResolved(
      parseBoardId(boardId),
      actorOf(claims, access),
      parseCommentId(commentId),
      true,
    );
  }

  @Post(':commentId/reopen')
  @RequireWorkspaceRole('editor')
  @HttpCode(204)
  @ApiOperation({ summary: 'Reopen the thread a comment is in' })
  reopen(
    @Param('boardId') boardId: string,
    @Param('commentId') commentId: string,
    @CurrentUser() claims: AccessTokenClaims,
    @WorkspaceAccess() access: EffectiveAccess,
  ): Promise<void> {
    return this.comments.setResolved(
      parseBoardId(boardId),
      actorOf(claims, access),
      parseCommentId(commentId),
      false,
    );
  }
}
