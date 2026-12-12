import { createBoardDoc, fillFromTemplate, project, systemTemplate } from '@moodynote/board-doc';
import {
  canCreateWorkspace,
  newBoardId,
  resolveEffectiveRole,
  type GlobalRole,
  type MemberCandidate,
  type UserGroupId,
  type UserId,
  type Workspace,
  type WorkspaceCreate,
  type MentionNames,
  type WorkspaceAccessEntry,
  type WorkspaceGroupAccess,
  type WorkspaceId,
  type WorkspaceRole,
  type WorkspaceWithAccess,
} from '@moodynote/shared-types';
import { Injectable } from '@nestjs/common';
import {
  GlobalRoleInsufficientError,
  UserNotFoundError,
  WorkspaceLastOwnerError,
  WorkspaceNotFoundError,
} from '../../common/errors/app-error';
import { requestContext } from '../../common/request-context';
import * as Y from 'yjs';
import { BoardRepository } from '../board/board.repository';
import { InstanceRepository } from '../instance/instance.repository';
import { PermissionService } from '../permission/permission.service';
import { NotificationService } from '../notification/notification.service';
import { RealtimeNotifier } from '../realtime/realtime-notifier';
import { UserRepository, avatarAddress } from '../user/user.repository';
import { WorkspaceRepository, type WorkspaceWithRoot } from './workspace.repository';
import { AuditService } from '../audit/audit.service';

// Kept small so the answer can never be read as a directory of the instance.
const CANDIDATE_LIMIT = 8;

const toWorkspace = (row: WorkspaceWithRoot): Workspace => ({
  id: row.id as WorkspaceId,
  organizationId: row.organizationId as Workspace['organizationId'],
  name: row.name,
  rootBoardId: row.rootBoardId,
  icon: row.rootIcon,
  iconColor: row.rootIconColor,
  createdBy: row.createdBy as UserId,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

@Injectable()
export class WorkspaceService {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly users: UserRepository,
    private readonly instance: InstanceRepository,
    private readonly permissions: PermissionService,
    private readonly realtime: RealtimeNotifier,
    private readonly notifications: NotificationService,
    private readonly audit: AuditService,
    private readonly boards: BoardRepository,
  ) {}

  async create(
    actorId: UserId,
    globalRole: GlobalRole,
    { name, template }: WorkspaceCreate,
  ): Promise<Workspace> {
    if (!canCreateWorkspace(globalRole)) {
      throw new GlobalRoleInsufficientError('owner', globalRole);
    }

    const organizationId = await this.instance.ensureOrganizationId();

    const rootBoardId = newBoardId();
    const doc = createBoardDoc(rootBoardId);
    if (template !== undefined) fillFromTemplate(doc, systemTemplate(template));
    const row = await this.workspaces.create(organizationId, name, actorId, {
      id: rootBoardId,
      state: Y.encodeStateAsUpdate(doc),
      stateVector: Y.encodeStateVector(doc),
    });
    if (template !== undefined) {
      await this.boards.replaceProjection(rootBoardId, project(doc).elements);
    }

    await this.permissions.invalidateUser(actorId, { tellOpenBoards: false });
    await this.instance.advanceSetup('workspace', 'you');

    return toWorkspace(row);
  }

  async listForUser(userId: UserId, globalRole: GlobalRole): Promise<WorkspaceWithAccess[]> {
    const rows =
      globalRole === 'super_admin'
        ? await this.workspaces.listAll()
        : await this.workspaces.listReachableBy(userId);

    const entries = await Promise.all(
      rows.map(async (row) => {
        const access = await this.permissions.resolve(userId, globalRole, row.id as WorkspaceId);
        return access === null
          ? null
          : {
              id: row.id as WorkspaceId,
              name: row.name,
              rootBoardId: row.rootBoardId,
              icon: row.rootIcon,
              iconColor: row.rootIconColor,
              role: access.role,
              createdAt: row.createdAt.toISOString(),
            };
      }),
    );

    return entries.filter((entry): entry is WorkspaceWithAccess => entry !== null);
  }

  async findById(workspaceId: WorkspaceId): Promise<Workspace> {
    const row = await this.workspaces.findById(workspaceId);
    if (!row) throw new WorkspaceNotFoundError(workspaceId);
    return toWorkspace(row);
  }

  async rename(workspaceId: WorkspaceId, name: string): Promise<Workspace> {
    const row = await this.workspaces.rename(workspaceId, name);
    if (!row) throw new WorkspaceNotFoundError(workspaceId);
    await this.realtime.boardsChanged(workspaceId, await this.workspaces.boardIdsOf(workspaceId));
    return toWorkspace(row);
  }

  async remove(workspaceId: WorkspaceId): Promise<void> {
    const row = await this.workspaces.findById(workspaceId);
    if (!row) throw new WorkspaceNotFoundError(workspaceId);
    const boardIds = await this.workspaces.boardIdsOf(workspaceId);
    await this.workspaces.softDelete(workspaceId, requestContext().userId);
    await this.realtime.boardsChanged(workspaceId, boardIds);
    await this.audit.record('workspace.deleted', {
      targetType: 'workspace',
      targetId: workspaceId,
      metadata: { name: row.name },
    });
  }

  mentionNames(
    workspaceId: WorkspaceId,
    personIds: string[],
    placeIds: string[],
  ): Promise<MentionNames> {
    return this.workspaces.mentionNames(workspaceId, personIds, placeIds);
  }

  async listAccess(workspaceId: WorkspaceId): Promise<WorkspaceAccessEntry[]> {
    const rows = await this.workspaces.listAccess(workspaceId);
    const entriesByUserId = new Map<string, WorkspaceAccessEntry>();

    for (const row of rows) {
      const entry = entriesByUserId.get(row.userId) ?? {
        userId: row.userId as UserId,
        displayName: row.displayName,
        email: row.email,
        avatarUrl: avatarAddress(row.userId, row.avatarVersion),
        role: 'viewer' as WorkspaceRole,
        directRole: null,
        viaGroups: [],
      };

      if (row.directRole !== null) entry.directRole = row.directRole;
      if (row.groupId !== null && row.groupRole !== null) {
        entry.viaGroups.push({
          groupId: row.groupId as UserGroupId,
          groupName: row.groupName ?? '',
          role: row.groupRole,
        });
      }

      entriesByUserId.set(row.userId, entry);
    }

    for (const entry of entriesByUserId.values()) {
      const roles = [
        ...(entry.directRole ? [entry.directRole] : []),
        ...entry.viaGroups.map((group) => group.role),
      ];
      entry.role = resolveEffectiveRole(roles) ?? 'viewer';
    }

    return [...entriesByUserId.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  async listMemberCandidates(workspaceId: WorkspaceId, query: string): Promise<MemberCandidate[]> {
    const rows = await this.workspaces.listMemberCandidates(workspaceId, query, CANDIDATE_LIMIT);
    return rows.map((row) => ({
      userId: row.userId as UserId,
      displayName: row.displayName,
      email: row.email,
      avatarUrl: avatarAddress(row.userId, row.avatarVersion),
    }));
  }

  async addMember(
    workspaceId: WorkspaceId,
    email: string,
    role: WorkspaceRole,
    actorId: UserId,
  ): Promise<WorkspaceAccessEntry[]> {
    const user = await this.users.findByEmail(email);
    if (!user) throw new UserNotFoundError();

    const previousRole = await this.workspaces.findMemberRole(workspaceId, user.id as UserId);
    if (previousRole !== null) await this.assertNotLastOwner(workspaceId, previousRole, role);
    await this.workspaces.upsertMember(workspaceId, user.id as UserId, role);
    await this.permissions.invalidateUser(user.id as UserId);
    await this.tellMember(workspaceId, user.id as UserId, previousRole, role, actorId);
    await this.audit.record(
      previousRole === null ? 'workspace.member_added' : 'workspace.member_role_changed',
      { targetType: 'workspace', targetId: workspaceId, metadata: { userId: user.id, role } },
    );

    return this.listAccess(workspaceId);
  }

  async changeMemberRole(
    workspaceId: WorkspaceId,
    userId: UserId,
    role: WorkspaceRole,
    actorId: UserId,
  ): Promise<void> {
    const currentRole = await this.workspaces.findMemberRole(workspaceId, userId);
    if (currentRole === null) throw new UserNotFoundError(userId);

    await this.assertNotLastOwner(workspaceId, currentRole, role);
    await this.workspaces.upsertMember(workspaceId, userId, role);
    await this.permissions.invalidateUser(userId);
    await this.tellMember(workspaceId, userId, currentRole, role, actorId);
    await this.audit.record('workspace.member_role_changed', {
      targetType: 'workspace',
      targetId: workspaceId,
      metadata: { userId, role },
    });
  }

  private async tellMember(
    workspaceId: WorkspaceId,
    userId: UserId,
    previousRole: WorkspaceRole | null,
    role: WorkspaceRole,
    actorId: UserId,
  ): Promise<void> {
    if (previousRole === role) return;
    const workspace = await this.workspaces.findById(workspaceId);
    if (workspace === null) return;
    await this.notifications.workspaceGiven({
      userId,
      actorId,
      change: previousRole === null ? 'added' : 'role',
      workspaceId,
      workspaceName: workspace.name,
      rootBoardId: workspace.rootBoardId,
      role,
    });
  }

  async removeMember(workspaceId: WorkspaceId, userId: UserId): Promise<void> {
    const currentRole = await this.workspaces.findMemberRole(workspaceId, userId);
    if (currentRole === null) throw new UserNotFoundError(userId);

    await this.assertNotLastOwner(workspaceId, currentRole, null);
    await this.workspaces.removeMember(workspaceId, userId);
    await this.permissions.invalidateUser(userId);
    await this.audit.record('workspace.member_removed', {
      targetType: 'workspace',
      targetId: workspaceId,
      metadata: { userId },
    });
  }

  async listGroupAccess(workspaceId: WorkspaceId): Promise<WorkspaceGroupAccess[]> {
    const rows = await this.workspaces.listGroupAccess(workspaceId);
    return rows.map((row) => ({
      groupId: row.groupId as UserGroupId,
      groupName: row.groupName,
      memberCount: row.memberCount,
      role: row.role,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async grantGroupAccess(
    workspaceId: WorkspaceId,
    groupId: UserGroupId,
    role: WorkspaceRole,
  ): Promise<void> {
    await this.workspaces.upsertGroupAccess(workspaceId, groupId, role);
    await this.permissions.invalidateGroup(groupId);
    await this.audit.record('workspace.group_added', {
      targetType: 'workspace',
      targetId: workspaceId,
      metadata: { groupId, role },
    });
  }

  async revokeGroupAccess(workspaceId: WorkspaceId, groupId: UserGroupId): Promise<void> {
    await this.workspaces.removeGroupAccess(workspaceId, groupId);
    // After the removal: a request in between would cache the role the group still gave.
    await this.permissions.invalidateGroup(groupId);
    await this.audit.record('workspace.group_removed', {
      targetType: 'workspace',
      targetId: workspaceId,
      metadata: { groupId },
    });
  }

  private async assertNotLastOwner(
    workspaceId: WorkspaceId,
    currentRole: WorkspaceRole,
    nextRole: WorkspaceRole | null,
  ): Promise<void> {
    if (currentRole !== 'owner' || nextRole === 'owner') return;

    if ((await this.workspaces.countDirectOwners(workspaceId)) <= 1) {
      throw new WorkspaceLastOwnerError([workspaceId]);
    }
  }
}
