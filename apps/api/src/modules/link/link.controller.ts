import {
  linkPreviewRequestSchema,
  type LinkPreview,
  type LinkPreviewRequest,
} from '@moodynote/shared-types';
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { RequireWorkspaceRole } from '../../common/decorators/workspace.decorators';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import type { AccessTokenClaims } from '../auth/token.service';
import { LinkService } from './link.service';
import { UserRateLimit } from '../../common/rate-limit/user-rate-limit';

const PREVIEW_LIMIT = { limit: 120, windowSeconds: 600 };

@ApiTags('links')
@Controller('links')
export class LinkController {
  constructor(private readonly links: LinkService) {}

  @Post('preview')
  @UserRateLimit(PREVIEW_LIMIT)
  // Editor, not viewer: this route makes the server open a connection the caller chose.
  @RequireWorkspaceRole('editor')
  @HttpCode(200)
  @ApiOperation({ summary: 'What a page says about itself, for a Link card' })
  preview(
    @Body(new ZodBody(linkPreviewRequestSchema)) body: LinkPreviewRequest,
    @CurrentUser() claims: AccessTokenClaims,
  ): Promise<LinkPreview> {
    return this.links.preview(body.workspaceId, claims.sub, body.url);
  }
}
