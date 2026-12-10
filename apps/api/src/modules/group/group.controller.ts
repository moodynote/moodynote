import {
  userGroupCreateSchema,
  userGroupMemberAddSchema,
  userGroupUpdateSchema,
  userIdSchema,
  type UserGroup,
  type UserGroupCreate,
  type UserGroupId,
  type UserGroupMember,
  type UserGroupMemberAdd,
  type UserGroupUpdate,
} from '@moodynote/shared-types';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequireGlobalRole } from '../../common/decorators/auth.decorators';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import type { AccessTokenClaims } from '../auth/token.service';
import { GroupService } from './group.service';

@ApiTags('groups')
@RequireGlobalRole('owner')
@Controller('groups')
export class GroupController {
  constructor(private readonly groups: GroupService) {}

  @Post()
  @ApiOperation({ summary: 'Create a group' })
  create(
    @CurrentUser() claims: AccessTokenClaims,
    @Body(new ZodBody(userGroupCreateSchema)) body: UserGroupCreate,
  ): Promise<UserGroup> {
    return this.groups.create(body, claims.sub);
  }

  @Get()
  @ApiOperation({ summary: 'All groups on the instance' })
  list(): Promise<UserGroup[]> {
    return this.groups.list();
  }

  @Patch(':groupId')
  @ApiOperation({ summary: 'Rename a group or change its description' })
  update(
    @Param('groupId') groupId: string,
    @Body(new ZodBody(userGroupUpdateSchema)) body: UserGroupUpdate,
  ): Promise<UserGroup> {
    return this.groups.update(groupId as UserGroupId, body);
  }

  @Delete(':groupId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a group, revoking every workspace it granted' })
  remove(@Param('groupId') groupId: string): Promise<void> {
    return this.groups.remove(groupId as UserGroupId);
  }

  @Get(':groupId/members')
  @ApiOperation({ summary: 'Members of a group' })
  listMembers(@Param('groupId') groupId: string): Promise<UserGroupMember[]> {
    return this.groups.listMembers(groupId as UserGroupId);
  }

  @Post(':groupId/members')
  @ApiOperation({ summary: 'Add a user; they immediately reach every workspace the group grants' })
  addMember(
    @Param('groupId') groupId: string,
    @Body(new ZodBody(userGroupMemberAddSchema)) body: UserGroupMemberAdd,
  ): Promise<UserGroupMember[]> {
    return this.groups.addMember(groupId as UserGroupId, body.email);
  }

  @Delete(':groupId/members/:userId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a user, revoking the access this group gave them' })
  removeMember(@Param('groupId') groupId: string, @Param('userId') userId: string): Promise<void> {
    return this.groups.removeMember(groupId as UserGroupId, userIdSchema.parse(userId));
  }
}
