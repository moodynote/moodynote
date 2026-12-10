import {
  adminPasswordResetSchema,
  adminUserCreateSchema,
  adminUserUpdateSchema,
  userIdSchema,
  userListQuerySchema,
  type AdminPasswordReset,
  type AdminUser,
  type AdminUserCreate,
  type AdminUserUpdate,
  type UserId,
  type UserList,
} from '@moodynote/shared-types';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireGlobalRole } from '../../common/decorators/auth.decorators';
import { UserNotFoundError } from '../../common/errors/app-error';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import { UserService } from './user.service';

@ApiTags('users')
@RequireGlobalRole('owner')
@Controller('users')
export class UserController {
  constructor(private readonly users: UserService) {}

  @Get()
  @ApiOperation({ summary: 'Accounts on the instance, filtered and paginated' })
  list(@Query() query: Record<string, string>): Promise<UserList> {
    return this.users.list(userListQuerySchema.parse(query));
  }

  @Post()
  @ApiOperation({ summary: 'Create an account directly, bypassing the registration toggle' })
  create(@Body(new ZodBody(adminUserCreateSchema)) body: AdminUserCreate): Promise<AdminUser> {
    return this.users.create(body);
  }

  @Get(':userId')
  @ApiOperation({ summary: 'One account' })
  findOne(@Param('userId') userId: string): Promise<AdminUser> {
    return this.users.findById(parseUserId(userId));
  }

  @Patch(':userId')
  @ApiOperation({ summary: 'Change display name, global role or active state' })
  update(
    @Param('userId') userId: string,
    @Body(new ZodBody(adminUserUpdateSchema)) body: AdminUserUpdate,
  ): Promise<AdminUser> {
    return this.users.update(parseUserId(userId), body);
  }

  @Post(':userId/password')
  @HttpCode(204)
  @ApiOperation({ summary: 'Set a new password for an account' })
  resetPassword(
    @Param('userId') userId: string,
    @Body(new ZodBody(adminPasswordResetSchema)) body: AdminPasswordReset,
  ): Promise<void> {
    return this.users.resetPassword(parseUserId(userId), body.password);
  }

  @Delete(':userId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an account: shut now, anonymised within a month or at once' })
  remove(@Param('userId') userId: string, @Query('now') now?: string): Promise<void> {
    return this.users.remove(parseUserId(userId), now === 'true');
  }
}

// A malformed id answers 404, not 400, so a caller learns nothing of what a valid one looks like.
const parseUserId = (value: string): UserId => {
  const parsed = userIdSchema.safeParse(value);
  if (!parsed.success) throw new UserNotFoundError(value);
  return parsed.data;
};
