import {
  memberCandidateQuerySchema,
  mentionNamesQuerySchema,
  userIdSchema,
  workspaceCreateSchema,
  workspaceGroupAccessUpsertSchema,
  workspaceIdSchema,
  workspaceMemberRoleUpdateSchema,
  workspaceMemberUpsertSchema,
  workspaceRenameSchema,
  type MemberCandidate,
  type MentionNames,
  type UserGroupId,
  type Workspace,
  type WorkspaceAccessEntry,
  type WorkspaceCreate,
  type WorkspaceGroupAccess,
  type WorkspaceGroupAccessUpsert,
  type WorkspaceMemberRoleUpdate,
  type WorkspaceMemberUpsert,
  type WorkspaceRename,
  type WorkspaceWithAccess,
} from '@moodynote/shared-types';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { RequireWorkspaceRole } from '../../common/decorators/workspace.decorators';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import type { AccessTokenClaims } from '../auth/token.service';
import { WorkspaceService } from './workspace.service';

@ApiTags('workspaces')
@Controller('workspaces')
export class WorkspaceController {
  constructor(private readonly workspaces: WorkspaceService) {}

  @Post()
  @ApiOperation({ summary: 'Create a workspace. SuperAdmin and global Owners only.' })
  create(
    @CurrentUser() claims: AccessTokenClaims,
    @Body(new ZodBody(workspaceCreateSchema)) body: WorkspaceCreate,
  ): Promise<Workspace> {
    return this.workspaces.create(claims.sub, claims.gr, body);
  }

  @Get()
  @ApiOperation({ summary: 'Workspaces the caller can reach, with their effective role' })
  list(@CurrentUser() claims: AccessTokenClaims): Promise<WorkspaceWithAccess[]> {
    return this.workspaces.listForUser(claims.sub, claims.gr);
  }

  @Get(':workspaceId')
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'A single workspace' })
  findOne(@Param('workspaceId') workspaceId: string): Promise<Workspace> {
    return this.workspaces.findById(workspaceIdSchema.parse(workspaceId));
  }

  @Patch(':workspaceId')
  @RequireWorkspaceRole('owner')
  @ApiOperation({ summary: 'Rename a workspace' })
  rename(
    @Param('workspaceId') workspaceId: string,
    @Body(new ZodBody(workspaceRenameSchema)) body: WorkspaceRename,
  ): Promise<Workspace> {
    return this.workspaces.rename(workspaceIdSchema.parse(workspaceId), body.name);
  }

  @Delete(':workspaceId')
  @RequireWorkspaceRole('owner')
  @HttpCode(204)
  @ApiOperation({ summary: 'Soft delete a workspace' })
  remove(@Param('workspaceId') workspaceId: string): Promise<void> {
    return this.workspaces.remove(workspaceIdSchema.parse(workspaceId));
  }

  @Get(':workspaceId/members')
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'Everyone with access, and where each of them gets it from' })
  listAccess(@Param('workspaceId') workspaceId: string): Promise<WorkspaceAccessEntry[]> {
    return this.workspaces.listAccess(workspaceIdSchema.parse(workspaceId));
  }

  @Get(':workspaceId/mention-names')
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'The last names of the people and boards gone mentions point at' })
  mentionNames(
    @Param('workspaceId') workspaceId: string,
    @Query() query: Record<string, string>,
  ): Promise<MentionNames> {
    const { people, places } = mentionNamesQuerySchema.parse(query);
    return this.workspaces.mentionNames(workspaceIdSchema.parse(workspaceId), people, places);
  }

  @Get(':workspaceId/member-candidates')
  @RequireWorkspaceRole('owner')
  @ApiOperation({ summary: 'Accounts an owner could add, matching what they have typed' })
  listMemberCandidates(
    @Param('workspaceId') workspaceId: string,
    @Query() query: Record<string, string>,
  ): Promise<MemberCandidate[]> {
    const { q } = memberCandidateQuerySchema.parse(query);
    return this.workspaces.listMemberCandidates(workspaceIdSchema.parse(workspaceId), q);
  }

  @Post(':workspaceId/members')
  @RequireWorkspaceRole('owner')
  @ApiOperation({ summary: 'Add an existing account by email' })
  addMember(
    @CurrentUser() claims: AccessTokenClaims,
    @Param('workspaceId') workspaceId: string,
    @Body(new ZodBody(workspaceMemberUpsertSchema)) body: WorkspaceMemberUpsert,
  ): Promise<WorkspaceAccessEntry[]> {
    return this.workspaces.addMember(
      workspaceIdSchema.parse(workspaceId),
      body.email,
      body.role,
      claims.sub,
    );
  }

  @Patch(':workspaceId/members/:userId')
  @RequireWorkspaceRole('owner')
  @HttpCode(204)
  @ApiOperation({ summary: 'Change a direct membership role' })
  changeMemberRole(
    @CurrentUser() claims: AccessTokenClaims,
    @Param('workspaceId') workspaceId: string,
    @Param('userId') userId: string,
    @Body(new ZodBody(workspaceMemberRoleUpdateSchema)) body: WorkspaceMemberRoleUpdate,
  ): Promise<void> {
    return this.workspaces.changeMemberRole(
      workspaceIdSchema.parse(workspaceId),
      userIdSchema.parse(userId),
      body.role,
      claims.sub,
    );
  }

  @Delete(':workspaceId/members/:userId')
  @RequireWorkspaceRole('owner')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a direct membership. Group-derived access is unaffected.' })
  removeMember(
    @Param('workspaceId') workspaceId: string,
    @Param('userId') userId: string,
  ): Promise<void> {
    return this.workspaces.removeMember(
      workspaceIdSchema.parse(workspaceId),
      userIdSchema.parse(userId),
    );
  }

  @Get(':workspaceId/groups')
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'Groups granted access to this workspace' })
  listGroupAccess(@Param('workspaceId') workspaceId: string): Promise<WorkspaceGroupAccess[]> {
    return this.workspaces.listGroupAccess(workspaceIdSchema.parse(workspaceId));
  }

  @Put(':workspaceId/groups')
  @RequireWorkspaceRole('owner')
  @HttpCode(204)
  @ApiOperation({ summary: 'Grant or change a group role on this workspace' })
  grantGroupAccess(
    @Param('workspaceId') workspaceId: string,
    @Body(new ZodBody(workspaceGroupAccessUpsertSchema)) body: WorkspaceGroupAccessUpsert,
  ): Promise<void> {
    return this.workspaces.grantGroupAccess(
      workspaceIdSchema.parse(workspaceId),
      body.groupId,
      body.role,
    );
  }

  @Delete(':workspaceId/groups/:groupId')
  @RequireWorkspaceRole('owner')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke a group from this workspace' })
  revokeGroupAccess(
    @Param('workspaceId') workspaceId: string,
    @Param('groupId') groupId: string,
  ): Promise<void> {
    return this.workspaces.revokeGroupAccess(
      workspaceIdSchema.parse(workspaceId),
      groupId as UserGroupId,
    );
  }
}
