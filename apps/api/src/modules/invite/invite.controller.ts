import {
  adminInviteCreateSchema,
  adminInviteUpdateSchema,
  inviteIdSchema,
  type AdminInvite,
  type AdminInviteCreate,
  type AdminInviteUpdate,
  type InviteId,
  type InviteList,
  type InviteSent,
} from '@moodynote/shared-types';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser as Claims, RequireGlobalRole } from '../../common/decorators/auth.decorators';
import { InviteNotFoundError } from '../../common/errors/app-error';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import type { AccessTokenClaims } from '../auth/token.service';
import { InviteService } from './invite.service';

@ApiTags('invites')
@RequireGlobalRole('owner')
@Controller('invites')
export class InviteController {
  constructor(private readonly invites: InviteService) {}

  @Get()
  @ApiOperation({ summary: 'Invites still waiting for an answer' })
  async list(): Promise<InviteList> {
    return { invites: await this.invites.list() };
  }

  @Post()
  @ApiOperation({
    summary:
      'Invite an address with no account, by email and by a link to copy, maybe into a workspace',
  })
  invite(
    @Claims() claims: AccessTokenClaims,
    @Body(new ZodBody(adminInviteCreateSchema)) body: AdminInviteCreate,
  ): Promise<InviteSent> {
    return this.invites.invite(body, { id: claims.sub, globalRole: claims.gr });
  }

  @Patch(':inviteId')
  @ApiOperation({ summary: 'Change the global role an invite gives' })
  setRole(
    @Param('inviteId') inviteId: string,
    @Body(new ZodBody(adminInviteUpdateSchema)) body: AdminInviteUpdate,
  ): Promise<AdminInvite> {
    return this.invites.setRole(parseInviteId(inviteId), body.globalRole);
  }

  @Post(':inviteId/resend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send a new link, ending the one sent before' })
  resend(
    @Claims() claims: AccessTokenClaims,
    @Param('inviteId') inviteId: string,
  ): Promise<InviteSent> {
    return this.invites.resend(parseInviteId(inviteId), claims.sub);
  }

  @Delete(':inviteId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke an invite, ending its link' })
  revoke(@Param('inviteId') inviteId: string): Promise<void> {
    return this.invites.revoke(parseInviteId(inviteId));
  }
}

const parseInviteId = (value: string): InviteId => {
  const parsed = inviteIdSchema.safeParse(value);
  if (!parsed.success) throw new InviteNotFoundError(value);
  return parsed.data;
};
