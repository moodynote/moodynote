import type { UserId, WorkspaceId } from '@moodynote/shared-types';
import {
  EmailIncorrectError,
  InstanceLastSuperAdminError,
  PasswordIncorrectError,
  WorkspaceLastOwnerError,
} from '../../common/errors/app-error';
import { AccountClosureService } from './account-closure.service';

const ADA = '01a03f32-0000-7000-8000-0000000000a1' as UserId;
const OWNED_WORKSPACE = '01a03f32-0000-7000-8000-0000000000c1' as WorkspaceId;
const DAY_MS = 24 * 60 * 60_000;

const setUp = ({
  globalRole = 'member',
  superAdmins = 1,
  soleOwnerOf = [],
  avatarVersion = 'v1',
  trashDays = 30,
  deletionDueAt = null,
  passwordHash = 'hash',
}: {
  globalRole?: string;
  superAdmins?: number;
  soleOwnerOf?: WorkspaceId[];
  avatarVersion?: string | null;
  trashDays?: number;
  deletionDueAt?: Date | null;
  passwordHash?: string | null;
} = {}) => {
  const done: string[] = [];
  const recorded: { action: string; metadata?: Record<string, unknown> }[] = [];
  const updates: Record<string, unknown>[] = [];
  const user = {
    id: ADA,
    email: 'ada@example.com',
    passwordHash,
    globalRole,
    isActive: true,
    avatarVersion,
    deletionDueAt,
  };
  const users = {
    findById: () => Promise.resolve(user),
    countActiveSuperAdmins: () => Promise.resolve(superAdmins),
    update: (_id: UserId, patch: Record<string, unknown>) => {
      updates.push(patch);
      return Promise.resolve(user);
    },
  };
  const service = new AccountClosureService(
    users as never,
    {
      anonymise: () => Promise.resolve(void done.push('anonymised')),
      findDueForAnonymisation: () => Promise.resolve([ADA]),
    } as never,
    { findWorkspacesSolelyOwnedBy: () => Promise.resolve(soleOwnerOf) } as never,
    { getSettings: () => Promise.resolve({ retentionGracePeriodDays: trashDays }) } as never,
    { verify: (_hash: string, password: string) => Promise.resolve(password === 'right') } as never,
    { revokeAllForUser: () => Promise.resolve(void done.push('sessions ended')) } as never,
    { remove: () => Promise.resolve(void done.push('picture removed')) } as never,
    { invalidateUser: () => Promise.resolve(void done.push('permissions forgotten')) } as never,
    {
      record: (action: string, event: { metadata?: Record<string, unknown> }) =>
        Promise.resolve(void recorded.push({ action, metadata: event.metadata })),
    } as never,
  );
  return { service, done, recorded, updates };
};

describe('deleting an account', () => {
  it('shuts it and ends its sessions now, and lets it go when the trash has kept it', async () => {
    const { service, done, recorded, updates } = setUp({ trashDays: 14 });
    const before = Date.now();

    await service.closeOwn(ADA, { password: 'right' });

    expect(done).toEqual(['sessions ended', 'permissions forgotten']);
    expect(updates[0]?.isActive).toBe(false);
    const dueTime = (updates[0]?.deletionDueAt as Date).getTime();
    expect(dueTime - before).toBeGreaterThanOrEqual(14 * DAY_MS);
    expect(dueTime - before).toBeLessThan(14 * DAY_MS + 60_000);
    expect(recorded.map((event) => event.action)).toEqual(['auth.account_deleted']);
  });

  it('never waits longer than a month, whatever the trash keeps', async () => {
    const { service, updates } = setUp({ trashDays: 365 });
    const before = Date.now();

    await service.closeByAdmin(ADA);

    const dueTime = (updates[0]?.deletionDueAt as Date).getTime();
    expect(dueTime - before).toBeLessThan(30 * DAY_MS + 60_000);
  });

  it('asks the person for their password, and does nothing without it', async () => {
    const { service, done } = setUp();

    await expect(service.closeOwn(ADA, { password: 'wrong' })).rejects.toBeInstanceOf(
      PasswordIncorrectError,
    );
    await expect(service.closeOwn(ADA, { email: 'ada@example.com' })).rejects.toBeInstanceOf(
      PasswordIncorrectError,
    );
    expect(done).toEqual([]);
  });

  it('asks a person who signs in only through the provider to write their email', async () => {
    const { service, done } = setUp({ passwordHash: null });

    await expect(service.closeOwn(ADA, { email: 'bob@example.com' })).rejects.toBeInstanceOf(
      EmailIncorrectError,
    );
    expect(done).toEqual([]);
    await service.closeOwn(ADA, { email: ' Ada@Example.com ' });
    expect(done).toEqual(['sessions ended', 'permissions forgotten']);
  });

  it('is refused while the person is the only owner of a workspace', async () => {
    const { service, done } = setUp({ soleOwnerOf: [OWNED_WORKSPACE] });

    await expect(service.closeByAdmin(ADA)).rejects.toBeInstanceOf(WorkspaceLastOwnerError);
    expect(done).toEqual([]);
  });

  it("is refused for the instance's last administrator", async () => {
    const { service } = setUp({ globalRole: 'super_admin', superAdmins: 1 });

    await expect(service.closeOwn(ADA, { password: 'right' })).rejects.toBeInstanceOf(
      InstanceLastSuperAdminError,
    );
  });

  it('by an administrator, now, takes the person at once', async () => {
    const { service, done, recorded } = setUp();

    await service.closeByAdmin(ADA, { anonymiseNow: true });

    expect(done).toEqual([
      'sessions ended',
      'permissions forgotten',
      'anonymised',
      'permissions forgotten',
      'picture removed',
    ]);
    expect(recorded.map((event) => event.action)).toEqual(['user.deleted', 'user.anonymised']);
  });

  it('of an account already waiting, now, does not start the month again', async () => {
    const { service, updates, recorded } = setUp({ deletionDueAt: new Date(Date.now() + DAY_MS) });

    await service.closeByAdmin(ADA, { anonymiseNow: true });

    expect(updates).toEqual([]);
    expect(recorded.map((event) => event.action)).toEqual(['user.anonymised']);
  });

  it('lets the accounts whose month is over go, once a round', async () => {
    const { service, done } = setUp({ avatarVersion: null });

    expect(await service.anonymiseDue(new Date())).toBe(1);
    expect(done).toEqual(['anonymised', 'permissions forgotten']);
  });
});
