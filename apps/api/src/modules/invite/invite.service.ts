import type {
  AdminInvite,
  AdminInviteCreate,
  GlobalRole,
  InviteDelivery,
  InviteId,
  InviteSent,
  UserId,
  WorkspaceId,
} from '@moodynote/shared-types';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  EmailAlreadyRegisteredError,
  InviteNotFoundError,
  WorkspaceNotFoundError,
  WorkspaceRoleInsufficientError,
} from '../../common/errors/app-error';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { MailService } from '../mail/mail.service';
import { PermissionService } from '../permission/permission.service';
import { UserRepository } from '../user/user.repository';
import {
  hashInviteToken,
  inviteEmail,
  inviteExpiry,
  inviteLink,
  newInviteToken,
} from './invite-link';
import { InviteRepository, type InviteLink, type InviteWithSender } from './invite.repository';
import { AuditService } from '../audit/audit.service';

export const toAdminInvite = (row: InviteWithSender): AdminInvite => ({
  id: row.id as InviteId,
  email: row.email,
  globalRole: row.globalRole,
  invitedBy: row.invitedByName,
  workspace:
    row.workspaceId === null || row.workspaceRole === null || row.workspaceName === null
      ? null
      : { id: row.workspaceId as WorkspaceId, role: row.workspaceRole, name: row.workspaceName },
  expiresAt: row.expiresAt.toISOString(),
});

@Injectable()
export class InviteService {
  private readonly logger = new Logger(InviteService.name);

  constructor(
    private readonly invites: InviteRepository,
    private readonly users: UserRepository,
    private readonly mail: MailService,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
    private readonly permissions: PermissionService,
  ) {}

  async list(): Promise<AdminInvite[]> {
    return (await this.invites.listWaiting()).map(toAdminInvite);
  }

  // Only an owner invites into a workspace: the inviter could have given that place directly.
  async invite(
    { email, globalRole: role, workspace }: AdminInviteCreate,
    inviter: { id: UserId; globalRole: GlobalRole },
  ): Promise<InviteSent> {
    if (workspace !== undefined) {
      const access = await this.permissions.resolve(inviter.id, inviter.globalRole, workspace.id);
      // A super admin is answered as an owner of any id, so the workspace is looked for as well.
      if (access === null || !(await this.invites.isWorkspaceOpen(workspace.id))) {
        throw new WorkspaceNotFoundError(workspace.id);
      }
      if (access.role !== 'owner') throw new WorkspaceRoleInsufficientError('owner', access.role);
    }
    if (await this.users.findByEmail(email)) throw new EmailAlreadyRegisteredError();
    const token = newInviteToken();
    const row = await this.invites.issue(
      email,
      role,
      workspace ?? null,
      newInviteLink(token, inviter.id),
    );
    await this.audit.record('invite.sent', {
      targetType: 'invite',
      targetId: row.id,
      metadata: {
        email,
        globalRole: role,
        ...(workspace === undefined
          ? {}
          : { workspaceId: workspace.id, workspaceRole: workspace.role }),
      },
    });
    return this.deliver(row.id as InviteId, token);
  }

  async resend(id: InviteId, invitedBy: UserId): Promise<InviteSent> {
    await this.findWaitingOrThrow(id);
    const token = newInviteToken();
    if (!(await this.invites.reissue(id, newInviteLink(token, invitedBy)))) {
      throw new InviteNotFoundError(id);
    }
    await this.audit.record('invite.resent', { targetType: 'invite', targetId: id });
    return this.deliver(id, token);
  }

  async setRole(id: InviteId, role: GlobalRole): Promise<AdminInvite> {
    await this.findWaitingOrThrow(id);
    if (!(await this.invites.setRole(id, role))) throw new InviteNotFoundError(id);
    await this.audit.record('invite.role_changed', {
      targetType: 'invite',
      targetId: id,
      metadata: { globalRole: role },
    });
    return toAdminInvite(await this.findWaitingOrThrow(id));
  }

  async revoke(id: InviteId): Promise<void> {
    const email = await this.invites.remove(id);
    if (email === null) throw new InviteNotFoundError(id);
    // Named in the event: once removed, nothing else records whom the invite was for.
    await this.audit.record('invite.revoked', {
      targetType: 'invite',
      targetId: id,
      metadata: { email },
    });
  }

  private async findWaitingOrThrow(id: InviteId): Promise<InviteWithSender> {
    const invite = await this.invites.findWaiting(id);
    if (invite === null) throw new InviteNotFoundError(id);
    return invite;
  }

  // A mail failure is reported in the answer, not thrown.
  private async deliver(id: InviteId, token: string): Promise<InviteSent> {
    const invite = await this.findWaitingOrThrow(id);
    const link = inviteLink(this.env.PUBLIC_URL, token);
    let delivery: InviteDelivery = 'unavailable';
    const sender = await this.mail.sender();
    if (sender !== null) {
      try {
        await sender.send({
          to: invite.email,
          ...inviteEmail({
            instanceName: sender.instanceName,
            invitedBy: invite.invitedByName,
            link,
          }),
        });
        delivery = 'sent';
      } catch (error) {
        this.logger.warn(
          `The invite to ${invite.email} was not sent: ${error instanceof Error ? error.message : String(error)}`,
        );
        delivery = 'failed';
      }
    }
    return { invite: toAdminInvite(invite), link, delivery };
  }
}

const newInviteLink = (token: string, invitedBy: UserId): InviteLink => ({
  tokenHash: hashInviteToken(token),
  expiresAt: inviteExpiry(new Date()),
  invitedBy,
});
