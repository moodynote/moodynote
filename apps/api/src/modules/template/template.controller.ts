import {
  boardTemplateCreateSchema,
  boardTemplateUpdateSchema,
  templateIdSchema,
  workspaceIdSchema,
  type BoardTemplate,
  type BoardTemplateCreate,
  type BoardTemplateUpdate,
  type TemplateId,
  type WorkspaceId,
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
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { RequireWorkspaceRole } from '../../common/decorators/workspace.decorators';
import {
  TemplateEmptyError,
  TemplateNotFoundError,
  WorkspaceNotFoundError,
} from '../../common/errors/app-error';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import { UserRateLimit } from '../../common/rate-limit/user-rate-limit';
import type { AccessTokenClaims } from '../auth/token.service';
import { TemplateService } from './template.service';

const SAVE_LIMIT = { limit: 30, windowSeconds: 600 };

const parseWorkspaceId = (value: string): WorkspaceId => {
  const parsed = workspaceIdSchema.safeParse(value);
  if (!parsed.success) throw new WorkspaceNotFoundError();
  return parsed.data;
};

const parseTemplateId = (value: string): TemplateId => {
  const parsed = templateIdSchema.safeParse(value);
  if (!parsed.success) throw new TemplateNotFoundError(value);
  return parsed.data;
};

@ApiTags('templates')
@Controller('workspaces/:workspaceId/templates')
export class TemplateController {
  constructor(private readonly templates: TemplateService) {}

  @Get()
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: "The workspace's templates, by name" })
  list(@Param('workspaceId') workspaceId: string): Promise<BoardTemplate[]> {
    return this.templates.list(parseWorkspaceId(workspaceId));
  }

  @Get(':templateId/content')
  @RequireWorkspaceRole('viewer')
  @Header('Content-Type', 'application/octet-stream')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: "A template's cards, as a Yjs update" })
  async content(
    @Param('workspaceId') workspaceId: string,
    @Param('templateId') templateId: string,
  ): Promise<StreamableFile> {
    return new StreamableFile(
      await this.templates.stateOf(parseWorkspaceId(workspaceId), parseTemplateId(templateId)),
    );
  }

  @Post()
  @RequireWorkspaceRole('editor')
  @UserRateLimit(SAVE_LIMIT)
  @ApiOperation({ summary: 'Save a board or a frame as a template' })
  create(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() claims: AccessTokenClaims,
    @Query(new ZodBody(boardTemplateCreateSchema)) query: BoardTemplateCreate,
    @Req() request: Request,
  ): Promise<BoardTemplate> {
    const bytes: unknown = request.body;
    if (!Buffer.isBuffer(bytes)) throw new TemplateEmptyError();
    return this.templates.create(parseWorkspaceId(workspaceId), claims.sub, query, bytes);
  }

  @Patch(':templateId')
  @RequireWorkspaceRole('editor')
  @ApiOperation({ summary: 'Rename a template' })
  rename(
    @Param('workspaceId') workspaceId: string,
    @Param('templateId') templateId: string,
    @Body(new ZodBody(boardTemplateUpdateSchema)) body: BoardTemplateUpdate,
  ): Promise<BoardTemplate> {
    return this.templates.rename(
      parseWorkspaceId(workspaceId),
      parseTemplateId(templateId),
      body.name,
    );
  }

  @Delete(':templateId')
  @RequireWorkspaceRole('editor')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a template; boards made from it keep what they were made with' })
  remove(
    @Param('workspaceId') workspaceId: string,
    @Param('templateId') templateId: string,
  ): Promise<void> {
    return this.templates.remove(parseWorkspaceId(workspaceId), parseTemplateId(templateId));
  }
}
