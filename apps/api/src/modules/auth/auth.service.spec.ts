import type { InviteId } from '@moodynote/shared-types';
import type { UserRow } from '../../database/schema';
import { hashInviteToken } from '../invite/invite-link';
import type { InviteWithSender } from '../invite/invite.repository';
import type { CreateUserInput } from '../user/user.repository';
import { AuthService } from './auth.service';

const TOKEN = 'the-token-the-email-carried-0123456789abc';
const INVITE_ID = '01a03f32-0000-7000-8000-0000000000b1' as InviteId;
const DAY_MS = 24 * 60 * 60_000;

const invite = (overrides: Partial<InviteWithSender> = {}): InviteWithSender => ({
  id: INVITE_ID,
  email: 'ada@example.com',
  globalRole: 'owner',
  tokenHash: hashInviteToken(TOKEN),
  expiresAt: new Date(Date.now() + DAY_MS),
  invitedBy: null,
  workspaceId: null,
  workspaceRole: null,
  acceptedAt: null,
  createdAt: new Date(),
  invitedByName: 'Admin',
  workspaceName: null,
  ...overrides,
});

const setUp = ({
  stored = invite(),
  accounts = [],
  taken = false,
}: {
  stored?: InviteWithSender | null;
  accounts?: string[];
  taken?: boolean;
} = {}) => {
  const created: CreateUserInput[] = [];
  const invites = {
    findByTokenHash: (hash: string) =>
      Promise.resolve(stored !== null && stored.tokenHash === hash ? stored : null),
    accept: (_id: InviteId, _at: Date, account: CreateUserInput) => {
      if (taken) return Promise.resolve(null);
      created.push(account);
      return Promise.resolve({
        id: '01a03f32-0000-7000-8000-0000000000a9',
        ...account,
        oidcSubject: null,
        avatarVersion: null,
        handColor: 'red',
        isActive: true,
        timeZone: null,
        digestSentAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      } as UserRow);
    },
  };
  const users = {
    findByEmail: (email: string) => Promise.resolve(accounts.includes(email) ? { email } : null),
  };
  const instance = {
    getSettings: () =>
      Promise.resolve({ registrationEnabled: false, oidcEnabled: false, oidcConfig: null }),
  };
  const passwords = { hash: (password: string) => Promise.resolve(`hashed:${password}`) };
  const tokens = {
    startSession: () =>
      Promise.resolve({ accessToken: 'a', refreshToken: 'r', familyId: 'f', expiresInSeconds: 1 }),
  };
  const service = new AuthService(
    users as never,
    instance as never,
    passwords as never,
    tokens as never,
    {} as never,
    invites as never,
    { record: () => Promise.resolve() } as never,
  );
  return { service, created };
};

const ACCEPT = {
  password: 'a-sufficiently-long-password',
  displayName: 'Ada',
  firstName: null,
  lastName: null,
};

describe('an invite link', () => {
  it('shows the address it was sent to and who sent it', async () => {
    const stored = invite();
    const { service } = setUp({ stored });

    expect(await service.previewInvite(TOKEN)).toEqual({
      email: 'ada@example.com',
      invitedBy: 'Admin',
      expiresAt: stored.expiresAt.toISOString(),
    });
  });

  it('makes the account at that address with the role it gives, though registration is closed', async () => {
    const { service, created } = setUp();

    const result = await service.acceptInvite(TOKEN, ACCEPT);

    expect(created).toEqual([
      {
        email: 'ada@example.com',
        passwordHash: 'hashed:a-sufficiently-long-password',
        displayName: 'Ada',
        firstName: null,
        lastName: null,
        globalRole: 'owner',
      },
    ]);
    expect(result.user).toMatchObject({ email: 'ada@example.com', globalRole: 'owner' });
    expect(result.session.accessToken).toBe('a');
  });

  it('answers a token it never issued, or one already used, as gone', async () => {
    await expect(setUp({ stored: null }).service.previewInvite(TOKEN)).rejects.toMatchObject({
      code: 'INVITE_NOT_FOUND',
    });
    await expect(
      setUp({ stored: invite({ acceptedAt: new Date() }) }).service.previewInvite(TOKEN),
    ).rejects.toMatchObject({ code: 'INVITE_NOT_FOUND' });
  });

  it('says so when it ran out', async () => {
    const { service, created } = setUp({
      stored: invite({ expiresAt: new Date(Date.now() - 1) }),
    });

    await expect(service.previewInvite(TOKEN)).rejects.toMatchObject({ code: 'INVITE_EXPIRED' });
    await expect(service.acceptInvite(TOKEN, ACCEPT)).rejects.toMatchObject({
      code: 'INVITE_EXPIRED',
    });
    expect(created).toHaveLength(0);
  });

  it('sends someone whose address has an account to sign in, used link or not', async () => {
    const accounts = ['ada@example.com'];

    await expect(setUp({ accounts }).service.acceptInvite(TOKEN, ACCEPT)).rejects.toMatchObject({
      code: 'EMAIL_ALREADY_REGISTERED',
    });
    await expect(
      setUp({ accounts, stored: invite({ acceptedAt: new Date() }) }).service.previewInvite(TOKEN),
    ).rejects.toMatchObject({ code: 'EMAIL_ALREADY_REGISTERED' });
  });

  it('makes nothing when the invite is taken from under it', async () => {
    const { service, created } = setUp({ taken: true });

    await expect(service.acceptInvite(TOKEN, ACCEPT)).rejects.toMatchObject({
      code: 'INVITE_NOT_FOUND',
    });
    expect(created).toHaveLength(0);
  });
});
