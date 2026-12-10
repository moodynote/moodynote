import type {
  AdminUser,
  AdminUserCreate,
  AdminUserUpdate,
  UserId,
  UserList,
  UserListQuery,
} from '@moodynote/shared-types';
import { Injectable } from '@nestjs/common';
import {
  EmailAlreadyRegisteredError,
  InstanceLastSuperAdminError,
  UserNotFoundError,
} from '../../common/errors/app-error';
import { AccountClosureService } from '../account/account-closure.service';
import { PasswordService } from '../auth/password.service';
import { PermissionService } from '../permission/permission.service';
import { toAdminUser, UserRepository } from './user.repository';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class UserService {
  constructor(
    private readonly users: UserRepository,
    private readonly closure: AccountClosureService,
    private readonly passwords: PasswordService,
    private readonly permissions: PermissionService,
    private readonly audit: AuditService,
  ) {}

  async list(query: UserListQuery): Promise<UserList> {
    const { rows, total } = await this.users.list(query);
    return { users: rows.map(toAdminUser), total };
  }

  async findById(id: UserId): Promise<AdminUser> {
    const row = await this.users.findById(id);
    if (!row) throw new UserNotFoundError(id);
    return toAdminUser(row);
  }

  async create(input: AdminUserCreate): Promise<AdminUser> {
    if (await this.users.findByEmail(input.email)) {
      throw new EmailAlreadyRegisteredError();
    }

    const row = await this.users.create({
      email: input.email,
      passwordHash: await this.passwords.hash(input.password),
      displayName: input.displayName,
      globalRole: input.globalRole,
    });
    await this.audit.record('user.created', {
      targetType: 'user',
      targetId: row.id,
      metadata: { via: 'admin', globalRole: input.globalRole },
    });

    return toAdminUser(row);
  }

  // Deactivating leaves an open access token valid until it expires; the next refresh fails.
  async update(id: UserId, patch: AdminUserUpdate): Promise<AdminUser> {
    const existing = await this.users.findById(id);
    if (!existing) throw new UserNotFoundError(id);

    const isLosingSuperAdmin =
      existing.globalRole === 'super_admin' &&
      existing.isActive &&
      ((patch.globalRole !== undefined && patch.globalRole !== 'super_admin') ||
        patch.isActive === false);

    if (isLosingSuperAdmin && (await this.users.countActiveSuperAdmins()) <= 1) {
      throw new InstanceLastSuperAdminError();
    }

    const isRestoring = patch.isActive === true && existing.deletionDueAt !== null;
    const row = await this.users.update(
      id,
      isRestoring ? { ...patch, deletionDueAt: null } : patch,
    );
    if (!row) throw new UserNotFoundError(id);
    if (isRestoring) await this.audit.record('user.restored', { targetType: 'user', targetId: id });

    // The permission cache holds the global role; a stale entry would keep a demoted admin's bypass.
    if (patch.globalRole !== undefined) {
      await this.permissions.invalidateUser(id);
    }
    await this.audit.record('user.updated', {
      targetType: 'user',
      targetId: id,
      metadata: {
        ...(patch.globalRole === undefined ? {} : { globalRole: patch.globalRole }),
        ...(patch.isActive === undefined ? {} : { isActive: patch.isActive }),
        ...(patch.displayName === undefined ? {} : { displayName: patch.displayName }),
      },
    });

    return toAdminUser(row);
  }

  async resetPassword(id: UserId, password: string): Promise<void> {
    const existing = await this.users.findById(id);
    if (!existing) throw new UserNotFoundError(id);

    await this.users.update(id, { passwordHash: await this.passwords.hash(password) });
    await this.audit.record('user.password_reset', { targetType: 'user', targetId: id });
  }

  remove(id: UserId, anonymiseNow: boolean): Promise<void> {
    return this.closure.closeByAdmin(id, { anonymiseNow });
  }
}
