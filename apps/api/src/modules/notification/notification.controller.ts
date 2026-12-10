import {
  notificationIdSchema,
  notificationPreferencesUpdateSchema,
  type NotificationList,
  type NotificationPreferences,
  type NotificationPreferencesUpdate,
} from '@moodynote/shared-types';
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import type { AccessTokenClaims } from '../auth/token.service';
import { NotificationService } from './notification.service';

@ApiTags('notifications')
@Controller('notifications')
export class NotificationController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  @ApiOperation({ summary: 'The newest notifications, and how many are unread' })
  list(@CurrentUser() claims: AccessTokenClaims): Promise<NotificationList> {
    return this.notifications.list(claims.sub);
  }

  // Declared before the routes with a parameter, so preferences is never read as an id.
  @Get('preferences')
  @ApiOperation({ summary: 'Which notifications come in the bell, and which by email' })
  preferences(@CurrentUser() claims: AccessTokenClaims): Promise<NotificationPreferences> {
    return this.notifications.preferences(claims.sub);
  }

  @Put('preferences')
  @ApiOperation({ summary: 'Save them, with the time zone the morning summary keeps' })
  savePreferences(
    @CurrentUser() claims: AccessTokenClaims,
    @Body(new ZodBody(notificationPreferencesUpdateSchema)) body: NotificationPreferencesUpdate,
  ): Promise<NotificationPreferences> {
    return this.notifications.savePreferences(claims.sub, body);
  }

  @Post('read')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark every notification read' })
  async markAllRead(@CurrentUser() claims: AccessTokenClaims): Promise<void> {
    await this.notifications.markAllRead(claims.sub);
  }

  // Another user's notification and a missing one get the same answer, so existence never leaks.
  @Delete(':notificationId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove one notification' })
  async remove(
    @CurrentUser() claims: AccessTokenClaims,
    @Param('notificationId') notificationId: string,
  ): Promise<void> {
    await this.notifications.remove(claims.sub, notificationIdSchema.parse(notificationId));
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove every notification' })
  async removeAll(@CurrentUser() claims: AccessTokenClaims): Promise<void> {
    await this.notifications.removeAll(claims.sub);
  }
}
