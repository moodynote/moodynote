import type { UserGroupId, UserId, WorkspaceId, WorkspaceRole } from '@moodynote/shared-types';
import type { Server } from 'node:http';
import request from 'supertest';
import { PermissionService } from '../src/modules/permission/permission.service';
import {
  bearer,
  createTestContext,
  resetState,
  seedUser,
  signIn,
  TEST_PASSWORD,
  type TestContext,
} from './support';

const ADMIN_EMAIL = 'admin@example.com';

let context: TestContext;
let server: Server;
let permissions: PermissionService;
let adminId: UserId;
let adminToken: string;

beforeAll(async () => {
  context = await createTestContext();
  server = context.app.getHttpServer() as Server;
  permissions = context.app.get(PermissionService);
});

afterAll(async () => {
  await context?.app.close();
});

beforeEach(async () => {
  await resetState(context);

  const bootstrap = await request(server)
    .post('/api/auth/bootstrap')
    .send({
      email: ADMIN_EMAIL,
      password: TEST_PASSWORD,
      displayName: 'Admin',
      instanceName: 'Studio',
    })
    .expect(201);

  adminToken = bootstrap.body.accessToken as string;
  adminId = bootstrap.body.user.id as UserId;
});

const admin = () => bearer(adminToken);

const createWorkspace = async (name: string): Promise<WorkspaceId> => {
  const { body } = await request(server)
    .post('/api/workspaces')
    .set(admin())
    .send({ name })
    .expect(201);
  return body.id as WorkspaceId;
};

const createGroup = async (name: string): Promise<UserGroupId> => {
  const { body } = await request(server)
    .post('/api/groups')
    .set(admin())
    .send({ name, description: null })
    .expect(201);
  return body.id as UserGroupId;
};

const addMember = (workspace: WorkspaceId, email: string, role: WorkspaceRole) =>
  request(server)
    .post(`/api/workspaces/${workspace}/members`)
    .set(admin())
    .send({ email, role })
    .expect(201);

const grantGroup = (workspace: WorkspaceId, groupId: UserGroupId, role: WorkspaceRole) =>
  request(server)
    .put(`/api/workspaces/${workspace}/groups`)
    .set(admin())
    .send({ groupId, role })
    .expect(204);

const joinGroup = (groupId: UserGroupId, email: string) =>
  request(server).post(`/api/groups/${groupId}/members`).set(admin()).send({ email }).expect(201);

/** Resolves as a plain member, so the super-admin bypass never masks a missing grant. */
const roleOf = async (userId: UserId, workspaceId: WorkspaceId): Promise<WorkspaceRole | null> =>
  (await permissions.resolve(userId, 'member', workspaceId))?.role ?? null;

describe('effective role', () => {
  it('is null when the user reaches the workspace by no route at all', async () => {
    const stranger = await seedUser(context, 'stranger@example.com');
    const workspace = await createWorkspace('Art');

    expect(await roleOf(stranger, workspace)).toBeNull();
  });

  it('comes from a direct membership', async () => {
    const user = await seedUser(context, 'direct@example.com');
    const workspace = await createWorkspace('Art');

    await addMember(workspace, 'direct@example.com', 'commenter');

    expect(await roleOf(user, workspace)).toBe('commenter');
  });

  it('comes from a group, with no row written per workspace', async () => {
    const user = await seedUser(context, 'grouped@example.com');
    const workspace = await createWorkspace('Art');
    const group = await createGroup('Grafici');

    await grantGroup(workspace, group, 'editor');
    await joinGroup(group, 'grouped@example.com');

    expect(await roleOf(user, workspace)).toBe('editor');
  });

  it('reaches every workspace the group holds, from one membership change', async () => {
    const user = await seedUser(context, 'grouped@example.com');
    const group = await createGroup('Grafici');
    const art = await createWorkspace('Art');
    const levels = await createWorkspace('Levels');

    await grantGroup(art, group, 'editor');
    await grantGroup(levels, group, 'editor');
    await joinGroup(group, 'grouped@example.com');

    expect(await roleOf(user, art)).toBe('editor');
    expect(await roleOf(user, levels)).toBe('editor');
  });

  it('takes the most permissive role across several groups', async () => {
    const user = await seedUser(context, 'multi@example.com');
    const workspace = await createWorkspace('Art');
    const viewers = await createGroup('Viewers');
    const editors = await createGroup('Editors');

    await grantGroup(workspace, viewers, 'viewer');
    await grantGroup(workspace, editors, 'editor');
    await joinGroup(viewers, 'multi@example.com');
    await joinGroup(editors, 'multi@example.com');

    expect(await roleOf(user, workspace)).toBe('editor');
  });

  it('never downgrades a direct role because a group grants less', async () => {
    const user = await seedUser(context, 'both@example.com');
    const workspace = await createWorkspace('Art');
    const group = await createGroup('Viewers');

    await addMember(workspace, 'both@example.com', 'editor');
    await grantGroup(workspace, group, 'viewer');
    await joinGroup(group, 'both@example.com');

    expect(await roleOf(user, workspace)).toBe('editor');
  });

  it('reports where the access comes from, for the "inherited from" badge', async () => {
    const user = await seedUser(context, 'grouped@example.com');
    const workspace = await createWorkspace('Art');
    const group = await createGroup('Grafici');

    await grantGroup(workspace, group, 'editor');
    await joinGroup(group, 'grouped@example.com');

    const access = await permissions.resolve(user, 'member', workspace);
    expect(access?.sources).toEqual([
      { type: 'group', role: 'editor', groupId: group, groupName: 'Grafici' },
    ]);
  });
});

describe('revocation', () => {
  const setupBothRoutes = async () => {
    const user = await seedUser(context, 'both@example.com');
    const workspace = await createWorkspace('Art');
    const group = await createGroup('Grafici');

    await grantGroup(workspace, group, 'viewer');
    await joinGroup(group, 'both@example.com');
    await addMember(workspace, 'both@example.com', 'editor');

    return { user, workspace, group };
  };

  it('leaves group access intact when the direct membership is removed', async () => {
    const { user, workspace } = await setupBothRoutes();

    await request(server)
      .delete(`/api/workspaces/${workspace}/members/${user}`)
      .set(admin())
      .expect(204);

    expect(await roleOf(user, workspace)).toBe('viewer');
  });

  it('leaves the direct membership intact when the user leaves the group', async () => {
    const { user, workspace, group } = await setupBothRoutes();

    await request(server).delete(`/api/groups/${group}/members/${user}`).set(admin()).expect(204);

    expect(await roleOf(user, workspace)).toBe('editor');
  });

  it('removes all access when both routes are withdrawn', async () => {
    const { user, workspace, group } = await setupBothRoutes();

    await request(server).delete(`/api/groups/${group}/members/${user}`).set(admin()).expect(204);
    await request(server)
      .delete(`/api/workspaces/${workspace}/members/${user}`)
      .set(admin())
      .expect(204);

    expect(await roleOf(user, workspace)).toBeNull();
  });

  it('revokes every member at once when the group is removed from the workspace', async () => {
    const user = await seedUser(context, 'grouped@example.com');
    const workspace = await createWorkspace('Art');
    const group = await createGroup('Grafici');

    await grantGroup(workspace, group, 'editor');
    await joinGroup(group, 'grouped@example.com');
    expect(await roleOf(user, workspace)).toBe('editor');

    await request(server)
      .delete(`/api/workspaces/${workspace}/groups/${group}`)
      .set(admin())
      .expect(204);

    expect(await roleOf(user, workspace)).toBeNull();
  });

  it('revokes access when the group itself is deleted', async () => {
    const user = await seedUser(context, 'grouped@example.com');
    const workspace = await createWorkspace('Art');
    const group = await createGroup('Grafici');

    await grantGroup(workspace, group, 'editor');
    await joinGroup(group, 'grouped@example.com');

    await request(server).delete(`/api/groups/${group}`).set(admin()).expect(204);

    expect(await roleOf(user, workspace)).toBeNull();
  });
});

describe('cache invalidation', () => {
  it('does not serve a stale denial after access is granted', async () => {
    const user = await seedUser(context, 'late@example.com');
    const workspace = await createWorkspace('Art');

    expect(await roleOf(user, workspace)).toBeNull();

    await addMember(workspace, 'late@example.com', 'editor');

    expect(await roleOf(user, workspace)).toBe('editor');
  });

  it('does not serve a stale grant after access is revoked', async () => {
    const user = await seedUser(context, 'early@example.com');
    const workspace = await createWorkspace('Art');

    await addMember(workspace, 'early@example.com', 'editor');
    expect(await roleOf(user, workspace)).toBe('editor');

    await request(server)
      .delete(`/api/workspaces/${workspace}/members/${user}`)
      .set(admin())
      .expect(204);

    expect(await roleOf(user, workspace)).toBeNull();
  });

  it('invalidates every member when a group gains a workspace', async () => {
    const first = await seedUser(context, 'one@example.com');
    const second = await seedUser(context, 'two@example.com');
    const workspace = await createWorkspace('Art');
    const group = await createGroup('Grafici');

    await joinGroup(group, 'one@example.com');
    await joinGroup(group, 'two@example.com');
    expect(await roleOf(first, workspace)).toBeNull();
    expect(await roleOf(second, workspace)).toBeNull();

    await grantGroup(workspace, group, 'commenter');

    expect(await roleOf(first, workspace)).toBe('commenter');
    expect(await roleOf(second, workspace)).toBe('commenter');
  });
});

describe('super admin', () => {
  it('reaches a workspace it is not a member of', async () => {
    const workspace = await createWorkspace('Art');
    const outsider = await seedUser(context, 'outsider@example.com', 'super_admin');

    expect(await permissions.resolve(outsider, 'super_admin', workspace)).toEqual({
      role: 'owner',
      sources: [{ type: 'global_admin', role: 'owner' }],
    });
  });

  it('is reported as a global admin rather than as a direct member', async () => {
    const workspace = await createWorkspace('Art');
    const outsider = await seedUser(context, 'outsider@example.com', 'super_admin');

    const access = await permissions.resolve(outsider, 'super_admin', workspace);
    expect(access?.sources[0]?.type).toBe('global_admin');
  });
});

describe('route authorization', () => {
  it('refuses workspace creation to a plain member', async () => {
    await seedUser(context, 'member@example.com');
    const token = await signIn(server, 'member@example.com');

    const { body } = await request(server)
      .post('/api/workspaces')
      .set(bearer(token))
      .send({ name: 'Nope' })
      .expect(403);

    expect(body.error.code).toBe('GLOBAL_ROLE_INSUFFICIENT');
  });

  it('refuses group management to a plain member', async () => {
    await seedUser(context, 'member@example.com');
    const token = await signIn(server, 'member@example.com');

    await request(server).get('/api/groups').set(bearer(token)).expect(403);
  });

  it('allows group management to a global owner', async () => {
    await seedUser(context, 'lead@example.com', 'owner');
    const token = await signIn(server, 'lead@example.com');

    await request(server).get('/api/groups').set(bearer(token)).expect(200);
  });

  it('hides a workspace from someone with no access', async () => {
    const workspace = await createWorkspace('Art');
    await seedUser(context, 'member@example.com');
    const token = await signIn(server, 'member@example.com');

    const { body } = await request(server)
      .get(`/api/workspaces/${workspace}`)
      .set(bearer(token))
      .expect(403);

    expect(body.error.code).toBe('WORKSPACE_ROLE_INSUFFICIENT');
  });

  it('refuses a viewer the right to add members', async () => {
    const workspace = await createWorkspace('Art');
    await seedUser(context, 'viewer@example.com');
    await addMember(workspace, 'viewer@example.com', 'viewer');
    const token = await signIn(server, 'viewer@example.com');

    await request(server)
      .post(`/api/workspaces/${workspace}/members`)
      .set(bearer(token))
      .send({ email: 'viewer@example.com', role: 'owner' })
      .expect(403);
  });

  it('treats a malformed workspace id as not found rather than confirming its shape', async () => {
    const { body } = await request(server)
      .get('/api/workspaces/not-a-uuid')
      .set(admin())
      .expect(404);

    expect(body.error.code).toBe('WORKSPACE_NOT_FOUND');
  });

  it('lists only the workspaces a member can reach', async () => {
    await createWorkspace('Hidden');
    const visible = await createWorkspace('Visible');
    await seedUser(context, 'member@example.com');
    await addMember(visible, 'member@example.com', 'viewer');
    const token = await signIn(server, 'member@example.com');

    const { body } = await request(server).get('/api/workspaces').set(bearer(token)).expect(200);

    expect(body).toEqual([
      {
        id: visible,
        name: 'Visible',
        rootBoardId: expect.any(String),
        icon: null,
        iconColor: null,
        role: 'viewer',
        createdAt: expect.any(String),
      },
    ]);
  });
});

describe('last owner', () => {
  it('refuses to remove the only direct owner', async () => {
    const workspace = await createWorkspace('Art');

    const { body } = await request(server)
      .delete(`/api/workspaces/${workspace}/members/${adminId}`)
      .set(admin())
      .expect(409);

    expect(body.error.code).toBe('WORKSPACE_LAST_OWNER');
  });

  it('refuses to demote the only direct owner', async () => {
    const workspace = await createWorkspace('Art');

    await request(server)
      .patch(`/api/workspaces/${workspace}/members/${adminId}`)
      .set(admin())
      .send({ role: 'editor' })
      .expect(409);
  });

  it('refuses to lower the only direct owner by adding them again', async () => {
    const workspace = await createWorkspace('Art');

    const { body } = await request(server)
      .post(`/api/workspaces/${workspace}/members`)
      .set(admin())
      .send({ email: ADMIN_EMAIL, role: 'editor' })
      .expect(409);

    expect(body.error.code).toBe('WORKSPACE_LAST_OWNER');
  });

  it('allows removing an owner once a second one exists', async () => {
    const workspace = await createWorkspace('Art');
    const second = await seedUser(context, 'second@example.com');

    await addMember(workspace, 'second@example.com', 'owner');
    await request(server)
      .delete(`/api/workspaces/${workspace}/members/${second}`)
      .set(admin())
      .expect(204);
  });

  it('does not count a group-granted owner as protecting the workspace', async () => {
    const workspace = await createWorkspace('Art');
    const group = await createGroup('Owners');
    await seedUser(context, 'grouped@example.com');

    await grantGroup(workspace, group, 'owner');
    await joinGroup(group, 'grouped@example.com');

    await request(server)
      .delete(`/api/workspaces/${workspace}/members/${adminId}`)
      .set(admin())
      .expect(409);
  });
});
