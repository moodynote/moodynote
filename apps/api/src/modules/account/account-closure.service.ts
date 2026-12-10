import {
  ACCOUNT_DELETION_MAX_DAYS,
  type AccountDeletion,
  type UserId,
} from '@moodynote/shared-types';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import {
  EmailIncorrectError,
  InstanceLastSuperAdminError,
  PasswordIncorrectError,
  UserNotFoundError,
  WorkspaceLastOwnerError,
} from '../../common/errors/app-error';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import type { UserRow } from '../../database/schema';
import { AvatarService } from '../asset/avatar.service';
import { AuditService } from '../audit/audit.service';
import { PasswordService } from '../auth/password.service';
import { TokenService } from '../auth/token.service';
import { InstanceRepository } from '../instance/instance.repository';
import { PermissionService } from '../permission/permission.service';
import { UserRepository } from '../user/user.repository';
import { WorkspaceRepository } from '../workspace/workspace.repository';
import { AccountRepository } from './account.repository';

const DAY_MS = 24 * 60 * 60_000;

@Injectable()
export class AccountClosureService {
  private readonly logger = new Logger(AccountClosureService.name);

  constructor(
    private readonly users: UserRepository,
    private readonly accounts: AccountRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly instance: InstanceRepository,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly avatars: AvatarService,
    private readonly permissions: PermissionService,
    private readonly audit: AuditService,
  ) {}

  async closeOwn(userId: UserId, confirmation: AccountDeletion): Promise<void> {
    const user = await this.users.findById(userId);
    if (user === null) throw new UserNotFoundError(userId);
    if (user.passwordHash !== null) {
      const isPasswordCorrect =
        'password' in confirmation &&
        (await this.passwords.verify(user.passwordHash, confirmation.password));
      if (!isPasswordCorrect) throw new PasswordIncorrectError();
    } else if (
      !('email' in confirmation) ||
      confirmation.email.trim().toLowerCase() !== user.email.toLowerCase()
    ) {
      throw new EmailIncorrectError();
    }

    const deletionDueAt = await this.scheduleDeletion(user);
    await this.audit.record('auth.account_deleted', {
      actorId: userId,
      targetType: 'user',
      targetId: userId,
      metadata: { goes: deletionDueAt.toISOString() },
    });
  }

  // With now, the account is anonymised at once, whether or not it is already waiting.
  async closeByAdmin(
    userId: UserId,
    { anonymiseNow = false }: { anonymiseNow?: boolean } = {},
  ): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) throw new UserNotFoundError(userId);

    if (user.deletionDueAt === null) {
      const deletionDueAt = await this.scheduleDeletion(user);
      await this.audit.record('user.deleted', {
        targetType: 'user',
        targetId: userId,
        metadata: { goes: deletionDueAt.toISOString() },
      });
    }
    if (anonymiseNow) await this.anonymise(user);
  }

  async anonymiseDue(now = new Date()): Promise<number> {
    let anonymisedCount = 0;
    for (const userId of await this.accounts.findDueForAnonymisation(now)) {
      try {
        const user = await this.users.findById(userId);
        if (user) {
          await this.anonymise(user);
          anonymisedCount += 1;
        }
      } catch (error) {
        this.logger.warn({ err: error, userId }, 'An account due to go is still here');
      }
    }
    return anonymisedCount;
  }

  private async scheduleDeletion(user: UserRow): Promise<Date> {
    const userId = user.id as UserId;
    if (
      user.globalRole === 'super_admin' &&
      user.isActive &&
      (await this.users.countActiveSuperAdmins()) <= 1
    ) {
      throw new InstanceLastSuperAdminError();
    }
    const orphanedWorkspaces = await this.workspaces.findWorkspacesSolelyOwnedBy(userId);
    if (orphanedWorkspaces.length > 0) throw new WorkspaceLastOwnerError(orphanedWorkspaces);

    const { retentionGracePeriodDays } = await this.instance.getSettings();
    const graceDays = Math.min(retentionGracePeriodDays, ACCOUNT_DELETION_MAX_DAYS);
    const deletionDueAt = new Date(Date.now() + graceDays * DAY_MS);
    await this.users.update(userId, { isActive: false, deletionDueAt });
    // Refreshes are refused from here; an access token already issued expires within minutes.
    await this.tokens.revokeAllForUser(userId);
    await this.permissions.invalidateUser(userId);
    return deletionDueAt;
  }

  private async anonymise(user: UserRow): Promise<void> {
    const userId = user.id as UserId;
    await this.accounts.anonymise(userId);
    await this.permissions.invalidateUser(userId);
    // The anonymised row cannot reach a leftover picture, so a failed removal only logs.
    if (user.avatarVersion !== null) {
      await this.avatars.remove(userId).catch((error: unknown) => {
        this.logger.warn(
          { err: error, userId },
          'The picture of a deleted account stayed in storage',
        );
      });
    }
    await this.audit.record('user.anonymised', { targetType: 'user', targetId: userId });
  }
}

const ROUND_INTERVAL_MS = 60 * 60_000;

@Injectable()
export class AccountKeeper implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly closure: AccountClosureService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.NODE_ENV === 'test') return;
    void this.round();
    this.timer = setInterval(() => void this.round(), ROUND_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer !== null) clearInterval(this.timer);
  }

  round(now = new Date()): Promise<number> {
    return this.closure.anonymiseDue(now);
  }
}
