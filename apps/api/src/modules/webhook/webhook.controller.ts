import {
  webhookCreateSchema,
  webhookUpdateSchema,
  workspaceIdSchema,
  type Webhook,
  type WebhookCreate,
  type WebhookCreated,
  type WebhookTest,
  type WebhookUpdate,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { RequireWorkspaceRole } from '../../common/decorators/workspace.decorators';
import { NotFoundError, WorkspaceNotFoundError } from '../../common/errors/app-error';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import { UserRateLimit } from '../../common/rate-limit/user-rate-limit';
import type { AccessTokenClaims } from '../auth/token.service';
import { WebhookService } from './webhook.service';

const TEST_MESSAGE_RATE_LIMIT = { limit: 20, windowSeconds: 600 };

const parseWorkspaceId = (value: string): WorkspaceId => {
  const parsed = workspaceIdSchema.safeParse(value);
  if (!parsed.success) throw new WorkspaceNotFoundError();
  return parsed.data;
};

const parseWebhookId = (value: string): string => {
  if (!z.uuid().safeParse(value).success) {
    throw new NotFoundError('WEBHOOK_NOT_FOUND', 'Webhook', value);
  }
  return value;
};

@ApiTags('webhooks')
@Controller('workspaces/:workspaceId/webhooks')
@RequireWorkspaceRole('owner')
export class WebhookController {
  constructor(private readonly webhooks: WebhookService) {}

  @Get()
  @ApiOperation({ summary: "The workspace's webhooks, oldest first" })
  list(@Param('workspaceId') workspaceId: string): Promise<Webhook[]> {
    return this.webhooks.list(parseWorkspaceId(workspaceId));
  }

  @Post()
  @ApiOperation({
    summary: 'Make a webhook; a JSON one has its signing secret in this answer only',
  })
  create(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() claims: AccessTokenClaims,
    @Body(new ZodBody(webhookCreateSchema)) body: WebhookCreate,
  ): Promise<WebhookCreated> {
    return this.webhooks.create(parseWorkspaceId(workspaceId), claims.sub, body);
  }

  @Patch(':webhookId')
  @ApiOperation({ summary: 'Change its events, pause it, or set it going again' })
  update(
    @Param('workspaceId') workspaceId: string,
    @Param('webhookId') webhookId: string,
    @Body(new ZodBody(webhookUpdateSchema)) body: WebhookUpdate,
  ): Promise<Webhook> {
    return this.webhooks.update(parseWorkspaceId(workspaceId), parseWebhookId(webhookId), body);
  }

  @Delete(':webhookId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a webhook' })
  remove(
    @Param('workspaceId') workspaceId: string,
    @Param('webhookId') webhookId: string,
  ): Promise<void> {
    return this.webhooks.remove(parseWorkspaceId(workspaceId), parseWebhookId(webhookId));
  }

  @Post(':webhookId/test')
  @HttpCode(200)
  @UserRateLimit(TEST_MESSAGE_RATE_LIMIT)
  @ApiOperation({ summary: 'Send a test message now, and say what the other end answered' })
  test(
    @Param('workspaceId') workspaceId: string,
    @Param('webhookId') webhookId: string,
  ): Promise<WebhookTest> {
    return this.webhooks.test(parseWorkspaceId(workspaceId), parseWebhookId(webhookId));
  }
}
