import { sql } from 'drizzle-orm';
import type { Server } from 'node:http';
import request from 'supertest';
import { REFRESH_COOKIE_NAME } from '../src/modules/auth/refresh-cookie';
import {
  cookieValue,
  createTestContext,
  expectConstraintViolation,
  findSetCookie,
  resetState,
  type TestContext,
} from './support';

const ADMIN = {
  email: 'admin@example.com',
  password: 'a-sufficiently-long-password',
  displayName: 'Admin',
  instanceName: 'Studio',
};

let context: TestContext;
let server: Server;

beforeAll(async () => {
  context = await createTestContext();
  server = context.app.getHttpServer() as Server;
});

afterAll(async () => {
  await context?.app.close();
});

beforeEach(async () => {
  await resetState(context);
});

const bootstrap = async () => {
  const response = await request(server).post('/api/auth/bootstrap').send(ADMIN).expect(201);
  const directive = findSetCookie(response.headers, REFRESH_COOKIE_NAME);
  if (!directive) throw new Error('bootstrap did not set a refresh cookie');

  return {
    accessToken: response.body.accessToken as string,
    refreshToken: cookieValue(directive),
    directive,
  };
};

describe('instance bootstrap', () => {
  it('reports that a fresh instance needs setting up', async () => {
    const { body } = await request(server).get('/api/auth/capabilities').expect(200);
    expect(body).toMatchObject({ requiresBootstrap: true, registrationEnabled: false });
  });

  it('creates the first account as super_admin', async () => {
    await bootstrap();
    const { body } = await request(server).get('/api/auth/capabilities').expect(200);
    expect(body.requiresBootstrap).toBe(false);
  });

  it('names the instance, which the sign-in screen then has something to display', async () => {
    await bootstrap();
    const { body } = await request(server).get('/api/auth/capabilities').expect(200);
    expect(body.instanceName).toBe('Studio');
  });

  it('closes permanently once an account exists', async () => {
    await bootstrap();
    const { body } = await request(server)
      .post('/api/auth/bootstrap')
      .send({ ...ADMIN, email: 'second@example.com' })
      .expect(403);

    expect(body.error.code).toBe('REGISTRATION_DISABLED');
  });

  it('rejects a password shorter than the policy allows', async () => {
    const { body } = await request(server)
      .post('/api/auth/bootstrap')
      .send({ ...ADMIN, password: 'short' })
      .expect(400);

    expect(body.error.code).toBe('VALIDATION_FAILED');
  });
});

describe('registration', () => {
  it('is refused while disabled, which is the default', async () => {
    await bootstrap();
    const { body } = await request(server)
      .post('/api/auth/register')
      .send({ email: 'someone@example.com', password: 'another-long-password', displayName: 'X' })
      .expect(403);

    expect(body.error.code).toBe('REGISTRATION_DISABLED');
  });
});

describe('login', () => {
  beforeEach(bootstrap);

  it('accepts the right password and returns the user', async () => {
    const { body } = await request(server)
      .post('/api/auth/login')
      .send({ email: ADMIN.email, password: ADMIN.password })
      .expect(200);

    expect(body.user).toMatchObject({ email: ADMIN.email, globalRole: 'super_admin' });
    expect(body.accessToken).toEqual(expect.any(String));
  });

  it('never returns the refresh token in the body', async () => {
    const { body } = await request(server)
      .post('/api/auth/login')
      .send({ email: ADMIN.email, password: ADMIN.password })
      .expect(200);

    expect(body.refreshToken).toBeUndefined();
  });

  it('sets the refresh cookie HttpOnly and scoped to the auth path', async () => {
    const response = await request(server)
      .post('/api/auth/login')
      .send({ email: ADMIN.email, password: ADMIN.password })
      .expect(200);

    const directive = findSetCookie(response.headers, REFRESH_COOKIE_NAME);
    expect(directive).toContain('HttpOnly');
    expect(directive).toContain('Path=/api/auth');
    expect(directive).toContain('SameSite=Lax');
  });

  it('rejects a wrong password without saying whether the account exists', async () => {
    const wrongPassword = await request(server)
      .post('/api/auth/login')
      .send({ email: ADMIN.email, password: 'not-the-right-password' })
      .expect(401);

    const unknownEmail = await request(server)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'not-the-right-password' })
      .expect(401);

    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknownEmail.body.error).toEqual(wrongPassword.body.error);
  });

  it('matches the account regardless of the case the email is typed in', async () => {
    await request(server)
      .post('/api/auth/login')
      .send({ email: 'ADMIN@Example.COM', password: ADMIN.password })
      .expect(200);
  });
});

const expireRefreshGrace = async () => {
  const graceKeys = await context.redis.keys('rt:grace:*');
  if (graceKeys.length > 0) await context.redis.del(...graceKeys);
};

describe('refresh token rotation', () => {
  it('issues a new token and invalidates the presented one', async () => {
    const { refreshToken } = await bootstrap();

    const rotated = await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshToken}`)
      .expect(200);

    const next = cookieValue(findSetCookie(rotated.headers, REFRESH_COOKIE_NAME)!);
    expect(next).not.toBe(refreshToken);

    await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${next}`)
      .expect(200);
  });

  it('destroys the whole family when a rotated token is replayed', async () => {
    const { refreshToken } = await bootstrap();

    const rotated = await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshToken}`)
      .expect(200);
    const live = cookieValue(findSetCookie(rotated.headers, REFRESH_COOKIE_NAME)!);
    await expireRefreshGrace();

    const replay = await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshToken}`)
      .expect(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${live}`)
      .expect(401);
  });

  it('honours a rotated token presented again at once, by a browser that never got the answer', async () => {
    const { refreshToken } = await bootstrap();

    await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshToken}`)
      .expect(200);

    const again = await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshToken}`)
      .expect(200);
    const next = cookieValue(findSetCookie(again.headers, REFRESH_COOKIE_NAME)!);

    await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${next}`)
      .expect(200);
  });

  it('does not revive a session signed out with a token used a moment before', async () => {
    const { refreshToken } = await bootstrap();
    const rotated = await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshToken}`)
      .expect(200);
    const live = cookieValue(findSetCookie(rotated.headers, REFRESH_COOKIE_NAME)!);

    await request(server)
      .post('/api/auth/logout')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${live}`)
      .expect(204);

    await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshToken}`)
      .expect(401);
  });

  it('clears the cookie when refreshing fails, so the client stops looping', async () => {
    const response = await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=not-a-real-token`)
      .expect(401);

    expect(findSetCookie(response.headers, REFRESH_COOKIE_NAME)).toContain(
      'Expires=Thu, 01 Jan 1970',
    );
  });

  it('rejects a request with no cookie at all', async () => {
    const { body } = await request(server).post('/api/auth/refresh').expect(401);
    expect(body.error.code).toBe('TOKEN_INVALID');
  });
});

describe('logout', () => {
  it('revokes the family, so the refresh token stops working', async () => {
    const { refreshToken } = await bootstrap();

    await request(server)
      .post('/api/auth/logout')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshToken}`)
      .expect(204);

    await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshToken}`)
      .expect(401);
  });

  it('ends the session from a token used a moment ago, which a browser that missed the answer holds', async () => {
    const { refreshToken } = await bootstrap();
    const rotated = await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshToken}`)
      .expect(200);
    const live = cookieValue(findSetCookie(rotated.headers, REFRESH_COOKIE_NAME)!);

    await request(server)
      .post('/api/auth/logout')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshToken}`)
      .expect(204);

    await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE_NAME}=${live}`)
      .expect(401);
  });

  it('succeeds without a cookie rather than erroring', async () => {
    await request(server).post('/api/auth/logout').expect(204);
  });
});

describe('protected routes', () => {
  it('are closed by default, without needing a decorator to say so', async () => {
    const { body } = await request(server).get('/api/auth/me').expect(401);
    expect(body.error.code).toBe('AUTHENTICATION_REQUIRED');
  });

  it('accept a valid access token', async () => {
    const { accessToken } = await bootstrap();
    const { body } = await request(server)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(body).toMatchObject({ email: ADMIN.email, globalRole: 'super_admin' });
  });

  it('reject a tampered token', async () => {
    const { accessToken } = await bootstrap();
    const { body } = await request(server)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken.slice(0, -2)}xx`)
      .expect(401);

    expect(body.error.code).toBe('TOKEN_INVALID');
  });

  it('reject a malformed Authorization header', async () => {
    await request(server).get('/api/auth/me').set('Authorization', 'Basic whatever').expect(401);
  });

  it('leave the health probes reachable without credentials', async () => {
    await request(server).get('/api/health').expect(200);
  });
});

describe('the colour a hand asks for', () => {
  it('is given when the account is made, the one the fewest accounts wear', async () => {
    const { accessToken } = await bootstrap();
    const first = await request(server)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(first.body.handColor).toBe('red');

    await request(server)
      .post('/api/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ email: 'second@example.com', password: ADMIN.password, displayName: 'Second' })
      .expect(201);
    const second = await request(server)
      .post('/api/auth/login')
      .send({ email: 'second@example.com', password: ADMIN.password })
      .expect(200);
    expect(second.body.user.handColor).toBe('maroon');
  });

  it('is changed by its owner, to one of the twelve, and never taken away', async () => {
    const { accessToken } = await bootstrap();
    const choose = (handColor: string | null) =>
      request(server)
        .patch('/api/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ handColor });

    expect((await choose('sky').expect(200)).body.handColor).toBe('sky');
    const me = await request(server)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(me.body.handColor).toBe('sky');

    expect((await choose(null).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect((await choose('chartreuse').expect(400)).body.error.code).toBe('VALIDATION_FAILED');
  });
});

describe('the way in', () => {
  it('waits for every new account, and is passed by choosing a name and a colour', async () => {
    const { accessToken } = await bootstrap();
    const authorization = { Authorization: `Bearer ${accessToken}` };
    const me = await request(server).get('/api/auth/me').set(authorization).expect(200);
    expect(me.body.welcomed).toBe(false);

    const welcome = (body: object) =>
      request(server).post('/api/auth/me/welcome').set(authorization).send(body);
    expect((await welcome({ displayName: 'Ada' }).expect(400)).body.error.code).toBe(
      'VALIDATION_FAILED',
    );
    expect(
      (await welcome({ displayName: '', handColor: 'blue' }).expect(400)).body.error.code,
    ).toBe('VALIDATION_FAILED');

    const passed = await welcome({ displayName: 'Ada', handColor: 'blue' }).expect(200);
    expect(passed.body).toMatchObject({ displayName: 'Ada', handColor: 'blue', welcomed: true });

    const again = await request(server)
      .post('/api/auth/login')
      .send({ email: ADMIN.email, password: ADMIN.password })
      .expect(200);
    expect(again.body.user).toMatchObject({ displayName: 'Ada', welcomed: true });
  });

  it('keeps that the practice wall was finished or skipped, and nothing else of it', async () => {
    const { accessToken } = await bootstrap();
    const authorization = { Authorization: `Bearer ${accessToken}` };
    const me = await request(server).get('/api/auth/me').set(authorization).expect(200);
    expect(me.body.practiced).toBe(false);

    const done = await request(server)
      .post('/api/auth/me/practiced')
      .set(authorization)
      .expect(200);
    expect(done.body).toMatchObject({ practiced: true, displayName: ADMIN.displayName });
  });
});

describe('the palette a person chooses', () => {
  it('is none until chosen, then the one chosen, everywhere they sign in, and can be given back', async () => {
    const { accessToken } = await bootstrap();
    const me = async () =>
      (
        await request(server)
          .get('/api/auth/me')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200)
      ).body as { palette: string | null };
    const choose = (palette: string | null) =>
      request(server)
        .patch('/api/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ palette });

    expect((await me()).palette).toBeNull();
    expect((await choose('slate').expect(200)).body.palette).toBe('slate');
    expect((await me()).palette).toBe('slate');

    const again = await request(server)
      .post('/api/auth/login')
      .send({ email: ADMIN.email, password: ADMIN.password })
      .expect(200);
    expect(again.body.user.palette).toBe('slate');

    expect((await choose(null).expect(200)).body.palette).toBeNull();
    expect((await choose('classic').expect(400)).body.error.code).toBe('VALIDATION_FAILED');
  });
});

describe('database constraints', () => {
  it('refuses a second account with the same email', async () => {
    await bootstrap();
    await expectConstraintViolation(
      context.db.execute(sql`
        insert into users (id, email, password_hash, display_name, global_role, hand_color)
        values (gen_random_uuid(), ${ADMIN.email}, 'x', 'Dupe', 'member', 'red')`),
      'users_email_unique',
    );
  });

  it('keeps one organization, made with the instance, and puts every workspace in it', async () => {
    const { accessToken } = await bootstrap();
    for (const name of ['Art', 'Sound']) {
      await request(server)
        .post('/api/workspaces')
        .set({ Authorization: `Bearer ${accessToken}` })
        .send({ name })
        .expect(201);
    }

    const [counted] = await context.db.execute<{ organizations: number; used: number }>(
      sql`select count(*)::int as organizations, (select count(distinct organization_id)::int from workspaces) as used from organizations`,
    );
    expect(counted).toEqual({ organizations: 1, used: 1 });
    await expectConstraintViolation(
      context.db.execute(sql`insert into organizations (id) values (gen_random_uuid())`),
      'organizations_one',
    );
  });

  it('refuses an account with neither a password nor an OIDC identity', async () => {
    await expectConstraintViolation(
      context.db.execute(sql`
        insert into users (id, email, password_hash, display_name, global_role, hand_color)
        values (gen_random_uuid(), 'ghost@example.com', null, 'Ghost', 'member', 'red')`),
      'users_authentication_method_check',
    );
  });

  it('refuses a hand colour that is not one of the twelve', async () => {
    await expectConstraintViolation(
      context.db.execute(sql`
        insert into users (id, email, password_hash, display_name, global_role, hand_color)
        values (gen_random_uuid(), 'tint@example.com', 'x', 'Tint', 'member', 'chartreuse')`),
      'users_hand_color_check',
    );
  });

  it('refuses a palette that is not one of the six', async () => {
    await expectConstraintViolation(
      context.db.execute(sql`
        insert into users (id, email, password_hash, display_name, global_role, hand_color, palette)
        values (gen_random_uuid(), 'hue@example.com', 'x', 'Hue', 'member', 'red', 'classic')`),
      'users_palette_check',
    );
  });

  it('refuses an email that is not already lowercased', async () => {
    await expectConstraintViolation(
      context.db.execute(sql`
        insert into users (id, email, password_hash, display_name, global_role, hand_color)
        values (gen_random_uuid(), 'Mixed@Example.com', 'x', 'Mixed', 'member', 'red')`),
      'users_email_lowercase_check',
    );
  });

  it('refuses a global role outside the shared enum', async () => {
    await expectConstraintViolation(
      context.db.execute(sql`
        insert into users (id, email, password_hash, display_name, global_role, hand_color)
        values (gen_random_uuid(), 'rogue@example.com', 'x', 'Rogue', 'root', 'red')`),
      'users_global_role_check',
    );
  });
});
