import type {
  AuthCapabilities,
  BootstrapRequest,
  CurrentUser,
  GlobalRole,
  InviteAccept,
  InviteId,
  InvitePreview,
  LoginRequest,
  PasswordChange,
  ProfileUpdate,
  RegisterRequest,
  UserId,
  Welcome,
} from '@moodynote/shared-types';
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  EmailAlreadyRegisteredError,
  InvalidCredentialsError,
  InviteExpiredError,
  InviteNotFoundError,
  PasswordIncorrectError,
  RegistrationDisabledError,
  UserNotFoundError,
} from '../../common/errors/app-error';
import { AvatarService } from '../asset/avatar.service';
import { imageLimitOf } from '../instance/image-limit';
import { InstanceRepository } from '../instance/instance.repository';
import { acceptedMetadata, hashInviteToken } from '../invite/invite-link';
import { InviteRepository, type InviteWithSender } from '../invite/invite.repository';
import { toCurrentUser, UserRepository } from '../user/user.repository';
import { PasswordService } from './password.service';
import { TokenService, type IssuedSession } from './token.service';
import { AuditService } from '../audit/audit.service';

export type AuthResult = {
  session: IssuedSession;
  user: CurrentUser;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly instance: InstanceRepository,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly avatars: AvatarService,
    private readonly invites: InviteRepository,
    private readonly audit: AuditService,
  ) {}

  async getCapabilities(): Promise<AuthCapabilities> {
    const [settings, userCount] = await Promise.all([
      this.instance.getSettings(),
      this.users.countAll(),
    ]);

    return {
      instanceName: settings.instanceName,
      registrationEnabled: settings.registrationEnabled,
      oidcEnabled: settings.oidcEnabled && settings.oidcConfig !== null,
      oidcProviderName: settings.oidcConfig?.providerName ?? null,
      requiresBootstrap: userCount === 0,
      imageLimitBytes: imageLimitOf(settings),
    };
  }

  // Guarded by the user count, not a flag, so no setting can reopen it once an account exists.
  async bootstrap(input: BootstrapRequest): Promise<AuthResult> {
    if ((await this.users.countAll()) > 0) {
      throw new RegistrationDisabledError();
    }

    await this.instance.ensureOrganizationId();
    await this.instance.updateSettings({ instanceName: input.instanceName, setupStep: 'access' });

    const user = await this.users.create({
      email: input.email,
      passwordHash: await this.passwords.hash(input.password),
      displayName: input.displayName,
      firstName: input.firstName,
      lastName: input.lastName,
      globalRole: 'super_admin',
    });
    await this.audit.record('user.created', {
      actorId: user.id as UserId,
      targetType: 'user',
      targetId: user.id,
      metadata: { via: 'setup', globalRole: 'super_admin' },
    });

    return {
      session: await this.tokens.startSession(user.id as UserId, user.globalRole),
      user: toCurrentUser(user),
    };
  }

  async register(input: RegisterRequest): Promise<AuthResult> {
    const settings = await this.instance.getSettings();
    if (!settings.registrationEnabled) {
      throw new RegistrationDisabledError();
    }

    if (await this.users.findByEmail(input.email)) {
      throw new EmailAlreadyRegisteredError();
    }

    const user = await this.users.create({
      email: input.email,
      passwordHash: await this.passwords.hash(input.password),
      displayName: input.displayName,
      firstName: input.firstName,
      lastName: input.lastName,
      globalRole: 'member',
    });
    await this.audit.record('user.created', {
      actorId: user.id as UserId,
      targetType: 'user',
      targetId: user.id,
      metadata: { via: 'registration', globalRole: 'member' },
    });

    return {
      session: await this.tokens.startSession(user.id as UserId, user.globalRole),
      user: toCurrentUser(user),
    };
  }

  async previewInvite(token: string): Promise<InvitePreview> {
    const invite = await this.requireUsableInvite(token);
    return {
      email: invite.email,
      invitedBy: invite.invitedByName,
      expiresAt: invite.expiresAt.toISOString(),
    };
  }

  // Works with registration closed: an administrator chose to let this address in.
  async acceptInvite(token: string, input: InviteAccept): Promise<AuthResult> {
    const invite = await this.requireUsableInvite(token);
    const user = await this.invites.accept(invite.id as InviteId, new Date(), {
      email: invite.email,
      passwordHash: await this.passwords.hash(input.password),
      displayName: input.displayName,
      firstName: input.firstName,
      lastName: input.lastName,
      globalRole: invite.globalRole,
    });
    if (user === null) {
      // The invite changed while the password was hashed; a fresh look throws the matching error.
      await this.requireUsableInvite(token);
      throw new InviteNotFoundError();
    }
    await this.audit.record('invite.accepted', {
      actorId: user.id as UserId,
      targetType: 'user',
      targetId: user.id,
      metadata: acceptedMetadata(invite),
    });

    return {
      session: await this.tokens.startSession(user.id as UserId, user.globalRole),
      user: toCurrentUser(user),
    };
  }

  // An address that has an account answers first, used link or not: either way they sign in.
  private async requireUsableInvite(token: string): Promise<InviteWithSender> {
    const invite = await this.invites.findByTokenHash(hashInviteToken(token));
    if (invite === null) throw new InviteNotFoundError();
    if (await this.users.findByEmail(invite.email)) throw new EmailAlreadyRegisteredError();
    if (invite.acceptedAt !== null) throw new InviteNotFoundError();
    if (invite.expiresAt.getTime() <= Date.now()) throw new InviteExpiredError();
    return invite;
  }

  async login(input: LoginRequest): Promise<AuthResult> {
    const user = await this.users.findByEmail(input.email);

    if (!user?.passwordHash) {
      // As slow as a real check, so response time does not reveal which emails have accounts.
      await this.passwords.verifyDummy(input.password);
      await this.recordRefusedSignIn(input.email, null);
      throw new InvalidCredentialsError();
    }

    if (!(await this.passwords.verify(user.passwordHash, input.password))) {
      await this.recordRefusedSignIn(input.email, user.id as UserId);
      throw new InvalidCredentialsError();
    }

    if (!user.isActive) {
      await this.recordRefusedSignIn(input.email, user.id as UserId);
      throw new InvalidCredentialsError();
    }

    await this.audit.record('auth.signed_in', {
      actorId: user.id as UserId,
      targetType: 'user',
      targetId: user.id,
    });

    return {
      session: await this.tokens.startSession(user.id as UserId, user.globalRole),
      user: toCurrentUser(user),
    };
  }

  // The role is read fresh on each refresh, so a change applies within one access token's life.
  async refresh(refreshToken: string): Promise<AuthResult> {
    const { userId, familyId } = await this.tokens.consumeRefreshToken(refreshToken);
    const user = await this.users.findById(userId);

    if (!user?.isActive) {
      // The whole family goes, so no sibling token can revive the session.
      await this.tokens.revokeFamily(familyId);
      throw new InvalidCredentialsError();
    }

    return {
      session: await this.tokens.continueSession(userId, familyId, user.globalRole),
      user: toCurrentUser(user),
    };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    await this.tokens.revokeByToken(refreshToken);
  }

  async currentUser(userId: UserId): Promise<CurrentUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new UserNotFoundError(userId);
    return toCurrentUser(user);
  }

  // Email and role are left out of this path on purpose.
  async updateProfile(userId: UserId, patch: ProfileUpdate): Promise<CurrentUser> {
    const user = await this.users.update(userId, patch);
    if (!user) throw new UserNotFoundError(userId);
    return toCurrentUser(user);
  }

  async welcome(userId: UserId, globalRole: GlobalRole, input: Welcome): Promise<CurrentUser> {
    const user = await this.users.update(userId, { ...input, welcomedAt: new Date() });
    if (!user) throw new UserNotFoundError(userId);
    if (globalRole !== 'member') await this.instance.advanceSetup('you', null);
    return toCurrentUser(user);
  }

  async markPracticed(userId: UserId): Promise<CurrentUser> {
    const user = await this.users.update(userId, { practicedAt: new Date() });
    if (!user) throw new UserNotFoundError(userId);
    return toCurrentUser(user);
  }

  // Bytes first: a failed write leaves the profile pointing at the picture it already had.
  async setAvatar(userId: UserId, bytes: Buffer): Promise<CurrentUser> {
    await this.avatars.store(userId, bytes);
    const user = await this.users.update(userId, { avatarVersion: randomUUID() });
    if (!user) throw new UserNotFoundError(userId);
    return toCurrentUser(user);
  }

  async removeAvatar(userId: UserId): Promise<CurrentUser> {
    await this.avatars.remove(userId);
    const user = await this.users.update(userId, { avatarVersion: null });
    if (!user) throw new UserNotFoundError(userId);
    return toCurrentUser(user);
  }

  private async recordRefusedSignIn(email: string, accountId: UserId | null): Promise<void> {
    await this.audit.record('auth.sign_in_refused', {
      actorId: null,
      targetType: accountId === null ? undefined : 'user',
      targetId: accountId,
      metadata: { email },
    });
  }

  // Every other session is revoked: a password changed on suspicion must shut out what it opened.
  async changePassword(userId: UserId, familyId: string, input: PasswordChange): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user?.passwordHash) throw new UserNotFoundError(userId);

    if (!(await this.passwords.verify(user.passwordHash, input.currentPassword))) {
      throw new PasswordIncorrectError();
    }

    await this.users.update(userId, {
      passwordHash: await this.passwords.hash(input.newPassword),
    });
    await this.tokens.revokeAllForUser(userId, familyId);
    await this.audit.record('auth.password_changed', {
      actorId: userId,
      targetType: 'user',
      targetId: userId,
    });
  }
}
