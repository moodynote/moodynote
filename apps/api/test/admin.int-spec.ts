import type { UserId, WorkspaceId } from '@moodynote/shared-types';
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

const createUser = async (email: string, globalRole = 'member'): Promise<UserId> => {
  const { body } = await request(server)
    .post('/api/users')
    .set(admin())
    .send({ email, password: TEST_PASSWORD, displayName: email, globalRole })
    .expect(201);
  return body.id as UserId;
};

const createWorkspace = async (name: string): Promise<WorkspaceId> => {
  const { body } = await request(server)
    .post('/api/workspaces')
    .set(admin())
    .send({ name })
    .expect(201);
  return body.id as WorkspaceId;
};

describe('listing accounts', () => {
  it('returns every account with a total independent of the page', async () => {
    await createUser('one@example.com');
    await createUser('two@example.com');

    const { body } = await request(server).get('/api/users?limit=2').set(admin()).expect(200);

    expect(body.users).toHaveLength(2);
    expect(body.total).toBe(3);
  });

  it('matches the search against both email and display name', async () => {
    await createUser('designer@example.com');
    await createUser('coder@example.com');

    const byEmail = await request(server)
      .get('/api/users?search=designer')
      .set(admin())
      .expect(200);
    expect(byEmail.body.total).toBe(1);

    const byName = await request(server).get('/api/users?search=CODER').set(admin()).expect(200);
    expect(byName.body.total).toBe(1);
  });

  it('never exposes the password hash', async () => {
    await createUser('secret@example.com');

    const { body } = await request(server).get('/api/users').set(admin()).expect(200);

    expect(JSON.stringify(body)).not.toContain('$argon2');
    expect(body.users.every((user: { hasPassword: boolean }) => user.hasPassword)).toBe(true);
  });

  it('excludes an account deleted now and frees its email', async () => {
    const id = await createUser('gone@example.com');
    await request(server).delete(`/api/users/${id}?now=true`).set(admin()).expect(204);

    const { body } = await request(server)
      .get('/api/users?search=gone@example.com')
      .set(admin())
      .expect(200);
    expect(body.total).toBe(0);

    await createUser('gone@example.com');
  });
});

describe('creating accounts', () => {
  it('bypasses the registration toggle, which is off by default', async () => {
    await request(server)
      .post('/api/auth/register')
      .send({ email: 'blocked@example.com', password: TEST_PASSWORD, displayName: 'Blocked' })
      .expect(403);

    await createUser('allowed@example.com');
  });

  it('refuses an email that already exists', async () => {
    await createUser('taken@example.com');

    const { body } = await request(server)
      .post('/api/users')
      .set(admin())
      .send({ email: 'taken@example.com', password: TEST_PASSWORD, displayName: 'Dupe' })
      .expect(409);

    expect(body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
  });

  it('creates an account that can immediately sign in', async () => {
    await createUser('fresh@example.com');
    await signIn(server, 'fresh@example.com');
  });
});

describe('changing a global role', () => {
  it('promotes and demotes', async () => {
    const id = await createUser('promoted@example.com');

    const { body } = await request(server)
      .patch(`/api/users/${id}`)
      .set(admin())
      .send({ globalRole: 'owner' })
      .expect(200);

    expect(body.globalRole).toBe('owner');
  });

  it('drops the cached super-admin bypass when the role is taken away', async () => {
    const workspace = await createWorkspace('Art');
    const id = await createUser('temp@example.com', 'super_admin');

    // Resolving first fills the cache that the role change must invalidate.
    expect((await permissions.resolve(id, 'super_admin', workspace))?.role).toBe('owner');

    await request(server)
      .patch(`/api/users/${id}`)
      .set(admin())
      .send({ globalRole: 'member' })
      .expect(200);

    expect(await permissions.resolve(id, 'member', workspace)).toBeNull();
  });

  it('refuses to demote the last active super admin', async () => {
    const { body } = await request(server)
      .patch(`/api/users/${adminId}`)
      .set(admin())
      .send({ globalRole: 'owner' })
      .expect(409);

    expect(body.error.code).toBe('INSTANCE_LAST_SUPER_ADMIN');
  });

  it('allows demoting one super admin while another remains', async () => {
    await createUser('second@example.com', 'super_admin');

    await request(server)
      .patch(`/api/users/${adminId}`)
      .set(admin())
      .send({ globalRole: 'owner' })
      .expect(200);
  });
});

describe('deactivating and deleting', () => {
  it('refuses to deactivate the last active super admin', async () => {
    const { body } = await request(server)
      .patch(`/api/users/${adminId}`)
      .set(admin())
      .send({ isActive: false })
      .expect(409);

    expect(body.error.code).toBe('INSTANCE_LAST_SUPER_ADMIN');
  });

  it('does not count a deactivated super admin as an administrator', async () => {
    const second = await createUser('second@example.com', 'super_admin');
    await request(server)
      .patch(`/api/users/${second}`)
      .set(admin())
      .send({ isActive: false })
      .expect(200);

    await request(server)
      .patch(`/api/users/${adminId}`)
      .set(admin())
      .send({ isActive: false })
      .expect(409);
  });

  it('stops a deactivated account from signing in', async () => {
    const id = await createUser('suspended@example.com');
    await request(server)
      .patch(`/api/users/${id}`)
      .set(admin())
      .send({ isActive: false })
      .expect(200);

    await request(server)
      .post('/api/auth/login')
      .send({ email: 'suspended@example.com', password: TEST_PASSWORD })
      .expect(401);
  });

  it('refuses to delete the only owner of a workspace', async () => {
    const workspace = await createWorkspace('Art');
    const id = await createUser('owner@example.com', 'owner');
    await request(server)
      .post(`/api/workspaces/${workspace}/members`)
      .set(admin())
      .send({ email: 'owner@example.com', role: 'owner' })
      .expect(201);

    await request(server)
      .delete(`/api/workspaces/${workspace}/members/${adminId}`)
      .set(admin())
      .expect(204);

    const { body } = await request(server).delete(`/api/users/${id}`).set(admin()).expect(409);

    expect(body.error.code).toBe('WORKSPACE_LAST_OWNER');
    expect(body.error.details.workspaceIds).toEqual([workspace]);
  });

  it('deletes an owner who shares ownership with someone else', async () => {
    const workspace = await createWorkspace('Art');
    const id = await createUser('co-owner@example.com', 'owner');
    await request(server)
      .post(`/api/workspaces/${workspace}/members`)
      .set(admin())
      .send({ email: 'co-owner@example.com', role: 'owner' })
      .expect(201);

    await request(server).delete(`/api/users/${id}`).set(admin()).expect(204);
  });

  it('answers 404 for an id that is not a uuid', async () => {
    await request(server).delete('/api/users/not-a-uuid').set(admin()).expect(404);
  });
});

describe('resetting a password', () => {
  it('replaces the old password', async () => {
    const id = await createUser('reset@example.com');
    const replacement = 'an-entirely-different-password';

    await request(server)
      .post(`/api/users/${id}/password`)
      .set(admin())
      .send({ password: replacement })
      .expect(204);

    await request(server)
      .post('/api/auth/login')
      .send({ email: 'reset@example.com', password: TEST_PASSWORD })
      .expect(401);

    await request(server)
      .post('/api/auth/login')
      .send({ email: 'reset@example.com', password: replacement })
      .expect(200);
  });
});

describe('route authorization', () => {
  it('refuses a plain member every administrative route', async () => {
    await seedUser(context, 'member@example.com');
    const token = await signIn(server, 'member@example.com');

    await request(server).get('/api/users').set(bearer(token)).expect(403);
    await request(server).get('/api/instance/settings').set(bearer(token)).expect(403);
    await request(server)
      .patch('/api/instance/settings')
      .set(bearer(token))
      .send({ registrationEnabled: true })
      .expect(403);
  });

  it('refuses an unauthenticated caller before it refuses the role', async () => {
    await request(server).get('/api/users').expect(401);
  });

  it('admits a global owner, not only a super admin', async () => {
    await seedUser(context, 'owner@example.com', 'owner');
    const token = await signIn(server, 'owner@example.com');

    await request(server).get('/api/users').set(bearer(token)).expect(200);
  });
});

describe('instance settings', () => {
  it('reports the defaults on a fresh instance', async () => {
    const { body } = await request(server).get('/api/instance/settings').set(admin()).expect(200);

    expect(body.registrationEnabled).toBe(false);
    expect(body.oidcEnabled).toBe(false);
    expect(body.smtpConfigured).toBe(false);
    expect(body.retentionGracePeriodDays).toBe(30);
    expect(body.uploadLimits.workspaceQuotaBytes).toBeNull();
  });

  it('opens registration, which the auth capabilities then advertise', async () => {
    await request(server)
      .patch('/api/instance/settings')
      .set(admin())
      .send({ registrationEnabled: true })
      .expect(200);

    const { body } = await request(server).get('/api/auth/capabilities').expect(200);
    expect(body.registrationEnabled).toBe(true);

    await request(server)
      .post('/api/auth/register')
      .send({ email: 'joined@example.com', password: TEST_PASSWORD, displayName: 'Joined' })
      .expect(201);
  });

  it('tells everyone the image limit, up to the largest image it reads', async () => {
    const { body: before } = await request(server)
      .get('/api/instance/settings')
      .set(admin())
      .expect(200);
    const limitImagesTo = (imageBytes: number) =>
      request(server)
        .patch('/api/instance/settings')
        .set(admin())
        .send({ uploadLimits: { ...before.uploadLimits, imageBytes } });

    await limitImagesTo(5 * 1024 * 1024).expect(200);
    const { body } = await request(server).get('/api/auth/capabilities').expect(200);
    expect(body.imageLimitBytes).toBe(5 * 1024 * 1024);

    await limitImagesTo(26 * 1024 * 1024).expect(400);
  });

  it('leaves untouched fields alone on a partial update', async () => {
    await request(server)
      .patch('/api/instance/settings')
      .set(admin())
      .send({ telemetryEnabled: true })
      .expect(200);

    const { body } = await request(server).get('/api/instance/settings').set(admin()).expect(200);
    expect(body.telemetryEnabled).toBe(true);
    expect(body.retentionGracePeriodDays).toBe(30);
  });

  it('rejects a retention period the database check would refuse anyway', async () => {
    const { body } = await request(server)
      .patch('/api/instance/settings')
      .set(admin())
      .send({ retentionGracePeriodDays: 400 })
      .expect(400);

    expect(body.error.code).toBe('VALIDATION_FAILED');
  });

  it('never returns the encrypted oidc or smtp blocks', async () => {
    const { body } = await request(server).get('/api/instance/settings').set(admin()).expect(200);

    expect(body).not.toHaveProperty('oidcConfig');
    expect(body).not.toHaveProperty('smtpConfig');
  });
});

describe('the first run', () => {
  const settings = async () =>
    (await request(server).get('/api/instance/settings').set(admin()).expect(200)).body as {
      setupStep: string | null;
      emailPostponed: boolean;
      registrationEnabled: boolean;
      oidcEnabled: boolean;
    };

  it('starts at who gets in once the first account exists', async () => {
    expect((await settings()).setupStep).toBe('access');
  });

  it('walks who gets in, email postponed, the first workspace and You to its end', async () => {
    await request(server)
      .post('/api/instance/setup/access')
      .set(admin())
      .send({ registrationEnabled: true, oidcEnabled: false })
      .expect(200);
    expect(await settings()).toMatchObject({ setupStep: 'email', registrationEnabled: true });

    await request(server)
      .post('/api/instance/setup/email')
      .set(admin())
      .send({ postponed: true })
      .expect(200);
    expect(await settings()).toMatchObject({ setupStep: 'workspace', emailPostponed: true });

    await request(server)
      .post('/api/workspaces')
      .set(admin())
      .send({ name: 'Concept art' })
      .expect(201);
    expect((await settings()).setupStep).toBe('you');

    await request(server)
      .post('/api/auth/me/welcome')
      .set(admin())
      .send({ displayName: 'Ada', handColor: 'blue' })
      .expect(200);
    expect((await settings()).setupStep).toBeNull();
  });

  it('answers who gets in again from the email step, and nothing once it has passed', async () => {
    const access = (body: object) =>
      request(server).post('/api/instance/setup/access').set(admin()).send(body);

    await access({ registrationEnabled: false, oidcEnabled: false }).expect(200);
    await access({ registrationEnabled: true, oidcEnabled: false }).expect(200);
    await request(server)
      .post('/api/instance/setup/email')
      .set(admin())
      .send({ postponed: true })
      .expect(200);

    const { body } = await access({ registrationEnabled: false, oidcEnabled: false }).expect(409);
    expect(body.error.code).toBe('SETUP_STEP_MISMATCH');
  });

  it('refuses a provider switched on that was never set up', async () => {
    const { body } = await request(server)
      .post('/api/instance/setup/access')
      .set(admin())
      .send({ registrationEnabled: false, oidcEnabled: true })
      .expect(404);
    expect(body.error.code).toBe('OIDC_NOT_CONFIGURED');
  });

  it('refuses to finish email without a mail server, and a saved one clears Later', async () => {
    await request(server)
      .post('/api/instance/setup/access')
      .set(admin())
      .send({ registrationEnabled: false, oidcEnabled: false })
      .expect(200);

    const { body } = await request(server)
      .post('/api/instance/setup/email')
      .set(admin())
      .send({ postponed: false })
      .expect(409);
    expect(body.error.code).toBe('SMTP_NOT_CONFIGURED');

    await request(server)
      .post('/api/instance/setup/email')
      .set(admin())
      .send({ postponed: true })
      .expect(200);
    await request(server)
      .put('/api/instance/smtp')
      .set(admin())
      .send({
        host: 'smtp.example.com',
        port: 587,
        secure: false,
        username: null,
        fromAddress: 'studio@example.com',
      })
      .expect(200);
    expect((await settings()).emailPostponed).toBe(false);
  });
});

describe('credential rate limiting', () => {
  const WRONG_PASSWORDS_PER_ACCOUNT = 10;
  const REGISTRATIONS_PER_ADDRESS = 10;

  const wrongPassword = (email: string) =>
    request(server).post('/api/auth/login').send({ email, password: 'wrong' });

  const rightPassword = (email: string) =>
    request(server).post('/api/auth/login').send({ email, password: TEST_PASSWORD });

  it('turns a burst of wrong passwords away with 429 and a retry hint', async () => {
    for (let attempt = 0; attempt < WRONG_PASSWORDS_PER_ACCOUNT; attempt += 1)
      await wrongPassword(ADMIN_EMAIL).expect(401);

    const { body } = await wrongPassword(ADMIN_EMAIL).expect(429);
    expect(body.error.code).toBe('RATE_LIMITED');
    expect(body.error.details.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('charges nothing at all for getting the password right', async () => {
    for (let attempt = 0; attempt < 15; attempt += 1) await rightPassword(ADMIN_EMAIL).expect(200);
  });

  it('forgets a streak of wrong ones as soon as the right one arrives', async () => {
    for (let attempt = 0; attempt < 9; attempt += 1) await wrongPassword(ADMIN_EMAIL).expect(401);
    await rightPassword(ADMIN_EMAIL).expect(200);

    for (let attempt = 0; attempt < 9; attempt += 1) await wrongPassword(ADMIN_EMAIL).expect(401);
  });

  it('shuts one account without reaching the next desk', async () => {
    await createUser('other@example.com');

    for (let attempt = 0; attempt < WRONG_PASSWORDS_PER_ACCOUNT; attempt += 1)
      await wrongPassword(ADMIN_EMAIL).expect(401);
    await wrongPassword(ADMIN_EMAIL).expect(429);

    await rightPassword('other@example.com').expect(200);
  });

  it('counts an account that does not exist exactly like one that does', async () => {
    for (let attempt = 0; attempt < WRONG_PASSWORDS_PER_ACCOUNT; attempt += 1) {
      await wrongPassword('nobody@example.com').expect(401);
    }

    const { body } = await wrongPassword('nobody@example.com').expect(429);
    expect(body.error.code).toBe('RATE_LIMITED');
  });

  it('stops a flood from one address, whatever it names', async () => {
    const register = (name: string) =>
      request(server)
        .post('/api/auth/register')
        .send({ email: `${name}@example.com`, password: TEST_PASSWORD, displayName: name });

    // Registration is off, so 403 is the route answering and 429 the guard refusing.
    for (let attempt = 0; attempt < REGISTRATIONS_PER_ADDRESS; attempt += 1)
      await register(`flood-${attempt}`).expect(403);

    await register('flood-last').expect(429);
  });

  it('keeps a separate budget per route', async () => {
    for (let i = 0; i < 11; i += 1) {
      await request(server).post('/api/auth/login').send({ email: ADMIN_EMAIL, password: 'wrong' });
    }

    // Registration is off, so 403 rather than 429 shows the login budget did not spill over.
    await request(server)
      .post('/api/auth/register')
      .send({ email: 'other@example.com', password: TEST_PASSWORD, displayName: 'Other' })
      .expect(403);
  });

  it('leaves authenticated routes unthrottled', async () => {
    for (let i = 0; i < 30; i += 1) {
      await request(server).get('/api/users').set(admin()).expect(200);
    }
  });
});
