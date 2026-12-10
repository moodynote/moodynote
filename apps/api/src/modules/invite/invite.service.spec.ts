import type {
  GlobalRole,
  InviteId,
  InviteWorkspace,
  UserId,
  WorkspaceId,
  WorkspaceRole,
} from '@moodynote/shared-types';
import type { MailMessage } from '../mail/mail.service';
import { hashInviteToken } from './invite-link';
import type { InviteLink, InviteWithSender } from './invite.repository';
import { InviteService } from './invite.service';

const ADMIN = {
  id: '01a03f32-0000-7000-8000-0000000000a1' as UserId,
  globalRole: 'owner' as const,
};
const WORKSPACE = '01a03f32-0000-7000-8000-0000000000c1' as WorkspaceId;
const INVITE = '01a03f32-0000-7000-8000-0000000000b1' as InviteId;

const setUp = ({
  accounts = [],
  mail = 'records',
  roleThere = 'owner',
}: {
  accounts?: string[];
  mail?: 'records' | 'refuses' | 'none';
  roleThere?: WorkspaceRole | null;
} = {}) => {
  const stored = new Map<string, InviteWithSender>();
  const sent: MailMessage[] = [];
  const invites = {
    listWaiting: () => Promise.resolve([...stored.values()]),
    findWaiting: (id: string) => Promise.resolve(stored.get(id) ?? null),
    issue: (
      email: string,
      globalRole: GlobalRole,
      workspace: InviteWorkspace | null,
      link: InviteLink,
    ) => {
      const existing = [...stored.values()].find((invite) => invite.email === email);
      const row: InviteWithSender = {
        id: existing?.id ?? INVITE,
        email,
        globalRole,
        tokenHash: link.tokenHash,
        expiresAt: link.expiresAt,
        invitedBy: link.invitedBy,
        workspaceId: workspace?.id ?? null,
        workspaceRole: workspace?.role ?? null,
        acceptedAt: null,
        createdAt: new Date(),
        invitedByName: 'Admin',
        workspaceName: workspace === null ? null : 'Concept art',
      };
      stored.set(row.id, row);
      return Promise.resolve(row);
    },
    reissue: (id: string, link: InviteLink) => {
      const row = stored.get(id);
      if (row === undefined) return Promise.resolve(false);
      stored.set(id, { ...row, ...link });
      return Promise.resolve(true);
    },
    setRole: (id: string, globalRole: GlobalRole) => {
      const row = stored.get(id);
      if (row === undefined) return Promise.resolve(false);
      stored.set(id, { ...row, globalRole });
      return Promise.resolve(true);
    },
    remove: (id: string) => {
      const email = stored.get(id)?.email ?? null;
      stored.delete(id);
      return Promise.resolve(email);
    },
    isWorkspaceOpen: (id: string) => Promise.resolve(id === WORKSPACE),
  };
  const permissions = {
    resolve: (_user: UserId, _role: GlobalRole, workspaceId: WorkspaceId) =>
      Promise.resolve(
        workspaceId === WORKSPACE && roleThere !== null ? { role: roleThere, sources: [] } : null,
      ),
  };
  const users = {
    findByEmail: (email: string) => Promise.resolve(accounts.includes(email) ? { email } : null),
  };
  const mailService = {
    sender: () =>
      Promise.resolve(
        mail === 'none'
          ? null
          : {
              instanceName: 'Studio',
              send: (message: MailMessage) => {
                if (mail === 'refuses') return Promise.reject(new Error('550 mailbox unavailable'));
                sent.push(message);
                return Promise.resolve();
              },
            },
      ),
  };
  const service = new InviteService(
    invites as never,
    users as never,
    mailService as never,
    { PUBLIC_URL: 'https://moody.example.com' } as never,
    { record: () => Promise.resolve() } as never,
    permissions as never,
  );
  return { service, stored, sent };
};

const tokenOf = (link: string): string => link.slice(link.lastIndexOf('/') + 1);

describe('InviteService', () => {
  it('emails a link whose token is stored only as its hash', async () => {
    const { service, stored, sent } = setUp();

    const answer = await service.invite({ email: 'ada@example.com', globalRole: 'member' }, ADMIN);

    expect(answer.delivery).toBe('sent');
    expect(answer.link).toMatch(/^https:\/\/moody\.example\.com\/invite\/[A-Za-z0-9_-]{43}$/);
    expect(answer.invite).toMatchObject({
      id: INVITE,
      email: 'ada@example.com',
      globalRole: 'member',
      invitedBy: 'Admin',
    });
    expect(stored.get(INVITE)?.tokenHash).toBe(hashInviteToken(tokenOf(answer.link)));
    expect(stored.get(INVITE)?.invitedBy).toBe(ADMIN.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe('ada@example.com');
    expect(sent[0]?.subject).toBe('Admin invited you to Studio');
    expect(sent[0]?.text).toContain(answer.link);
  });

  it('still answers with the link when no mail server is set up, or the server refuses it', async () => {
    const unset = setUp({ mail: 'none' });
    const refused = setUp({ mail: 'refuses' });

    const withoutServer = await unset.service.invite(
      { email: 'ada@example.com', globalRole: 'member' },
      ADMIN,
    );
    const whenRefused = await refused.service.invite(
      { email: 'ada@example.com', globalRole: 'member' },
      ADMIN,
    );

    expect(withoutServer.delivery).toBe('unavailable');
    expect(withoutServer.link).toContain('/invite/');
    expect(whenRefused.delivery).toBe('failed');
    expect(whenRefused.link).toContain('/invite/');
  });

  it('refuses an address that already has an account', async () => {
    const { service, stored, sent } = setUp({ accounts: ['ada@example.com'] });

    await expect(
      service.invite({ email: 'ada@example.com', globalRole: 'member' }, ADMIN),
    ).rejects.toMatchObject({ code: 'EMAIL_ALREADY_REGISTERED' });
    expect(stored.size).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it('sends a new link again, and the one sent before stops matching', async () => {
    const { service, stored } = setUp();
    const first = await service.invite({ email: 'ada@example.com', globalRole: 'member' }, ADMIN);

    const again = await service.resend(INVITE, ADMIN.id);

    expect(again.link).not.toBe(first.link);
    expect(stored.get(INVITE)?.tokenHash).toBe(hashInviteToken(tokenOf(again.link)));
    expect(stored.get(INVITE)?.tokenHash).not.toBe(hashInviteToken(tokenOf(first.link)));
  });

  it('changes the role an invite gives, and revokes it', async () => {
    const { service, stored } = setUp();
    await service.invite({ email: 'ada@example.com', globalRole: 'member' }, ADMIN);

    expect((await service.setRole(INVITE, 'owner')).globalRole).toBe('owner');
    await service.revoke(INVITE);
    expect(stored.size).toBe(0);
  });

  it('answers that an invite is gone when it is no longer waiting', async () => {
    const { service } = setUp();

    await expect(service.resend(INVITE, ADMIN.id)).rejects.toMatchObject({
      code: 'INVITE_NOT_FOUND',
    });
    await expect(service.setRole(INVITE, 'owner')).rejects.toMatchObject({
      code: 'INVITE_NOT_FOUND',
    });
    await expect(service.revoke(INVITE)).rejects.toMatchObject({ code: 'INVITE_NOT_FOUND' });
  });

  it('invites into a workspace the sender owns, and says which', async () => {
    const { service, stored } = setUp();
    const answer = await service.invite(
      {
        email: 'ada@example.com',
        globalRole: 'member',
        workspace: { id: WORKSPACE, role: 'editor' },
      },
      ADMIN,
    );

    expect(answer.invite.workspace).toEqual({ id: WORKSPACE, role: 'editor', name: 'Concept art' });
    expect(stored.get(INVITE)?.workspaceRole).toBe('editor');
  });

  it('refuses a workspace the sender does not own, or that is not there', async () => {
    const editor = setUp({ roleThere: 'editor' });
    await expect(
      editor.service.invite(
        {
          email: 'ada@example.com',
          globalRole: 'member',
          workspace: { id: WORKSPACE, role: 'viewer' },
        },
        ADMIN,
      ),
    ).rejects.toMatchObject({ code: 'WORKSPACE_ROLE_INSUFFICIENT' });

    const missingWorkspaceId = '01a03f32-0000-7000-8000-0000000000c2' as WorkspaceId;
    await expect(
      setUp().service.invite(
        {
          email: 'ada@example.com',
          globalRole: 'member',
          workspace: { id: missingWorkspaceId, role: 'viewer' },
        },
        ADMIN,
      ),
    ).rejects.toMatchObject({ code: 'WORKSPACE_NOT_FOUND' });
    expect(editor.stored.size).toBe(0);
  });
});
