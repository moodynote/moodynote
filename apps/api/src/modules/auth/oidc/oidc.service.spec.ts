import { sealSecret } from '../../../common/crypto/secret-box';
import {
  CLIENT_ID,
  CLIENT_SECRET,
  startFakeProvider,
  type FakeProvider,
} from '../../../../test/oidc-provider';
import { OidcRefused, OidcService, safeNext } from './oidc.service';

const SECRET_KEY = 'k'.repeat(48);
const PUBLIC_URL = 'https://notes.example';

type Row = {
  id: string;
  email: string;
  displayName: string;
  firstName: string | null;
  lastName: string | null;
  passwordHash: string | null;
  oidcSubject: string | null;
  globalRole: string;
  isActive: boolean;
  avatarVersion: string | null;
  handColor: string | null;
  palette: string;
  createdAt: Date;
};

const row = (overrides: Partial<Row>): Row => ({
  id: `user-${String(Math.random()).slice(2, 8)}`,
  email: 'ada@example.com',
  displayName: 'Ada',
  firstName: null,
  lastName: null,
  passwordHash: 'hash',
  oidcSubject: null,
  globalRole: 'member',
  isActive: true,
  avatarVersion: null,
  handColor: null,
  palette: 'default',
  createdAt: new Date(),
  ...overrides,
});

let provider: FakeProvider;
beforeAll(async () => {
  provider = await startFakeProvider();
});
afterAll(() => provider.close());

const setUp = ({
  accounts = [] as Row[],
  invite = null as { id: string; globalRole: string } | null,
  enabled = true,
} = {}) => {
  const users = [...accounts];
  const created: Row[] = [];
  const recorded: { action: string; metadata?: Record<string, unknown> }[] = [];
  const accepted: string[] = [];
  const redisStore = new Map<string, string>();
  const create = (input: Partial<Row>) => {
    const user = row({ ...input });
    users.push(user);
    created.push(user);
    return user;
  };
  const service = new OidcService(
    {
      getSettings: () =>
        Promise.resolve({
          oidcEnabled: enabled,
          oidcConfig: {
            providerName: 'Team',
            issuerUrl: provider.issuer,
            clientId: CLIENT_ID,
            clientSecretEncrypted: sealSecret(SECRET_KEY, CLIENT_SECRET),
          },
        }),
    } as never,
    {
      findByOidcSubject: (identity: string) =>
        Promise.resolve(users.find((user) => user.oidcSubject === identity) ?? null),
      findByEmail: (email: string) =>
        Promise.resolve(users.find((user) => user.email === email) ?? null),
      update: (id: string, patch: Partial<Row>) => {
        const user = users.find((candidate) => candidate.id === id);
        if (user !== undefined) Object.assign(user, patch);
        return Promise.resolve(user ?? null);
      },
      create: (input: Partial<Row>) => Promise.resolve(create(input)),
    } as never,
    {
      findOpenFor: () => Promise.resolve(invite),
      accept: (id: string, _at: Date, input: Partial<Row>) => {
        accepted.push(id);
        return Promise.resolve(create(input));
      },
    } as never,
    {
      startSession: (userId: string) =>
        Promise.resolve({
          accessToken: `access-${userId}`,
          refreshToken: 'refresh',
          familyId: 'family',
          expiresInSeconds: 900,
        }),
    } as never,
    {
      record: (action: string, event: { metadata?: Record<string, unknown> }) =>
        Promise.resolve(void recorded.push({ action, metadata: event.metadata })),
    } as never,
    {
      set: (key: string, value: string) => Promise.resolve(void redisStore.set(key, value)),
      getdel: (key: string) => {
        const value = redisStore.get(key) ?? null;
        redisStore.delete(key);
        return Promise.resolve(value);
      },
    } as never,
    { PUBLIC_URL, MOODYNOTE_SECRET_KEY: SECRET_KEY } as never,
  );
  return { service, users, created, recorded, accepted };
};

const callbackQueryFromProvider = async (service: OidcService, next = '/w/1') => {
  const response = await fetch(await service.start(next), { redirect: 'manual' });
  const callbackUrl = new URL(response.headers.get('location') ?? '');
  return {
    code: callbackUrl.searchParams.get('code'),
    state: callbackUrl.searchParams.get('state'),
  };
};

const signIn = async (service: OidcService, next?: string) =>
  service.callback(await callbackQueryFromProvider(service, next));

const refusal = async (attempt: Promise<unknown>) => {
  const error: unknown = await attempt.catch((caught: unknown) => caught);
  if (!(error instanceof OidcRefused)) throw new Error(`Expected a refusal, got ${String(error)}`);
  return error.reason;
};

beforeEach(() => {
  provider.person = {
    sub: 'person-1',
    email: 'ada@example.com',
    email_verified: true,
    name: 'Ada',
  };
  provider.signsNextWithUnpublishedKey = false;
  provider.omitsProfileFromIdTokens = false;
});

describe('signing in through the provider', () => {
  it('sends the person with PKCE, a state, a nonce and the standard scopes', async () => {
    const { service } = setUp();
    const address = new URL(await service.start('/w/1'));

    expect(address.origin).toBe(provider.issuer);
    expect(address.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(address.searchParams.get('redirect_uri')).toBe(`${PUBLIC_URL}/api/auth/oidc/callback`);
    expect(address.searchParams.get('scope')).toBe('openid email profile');
    expect(address.searchParams.get('code_challenge_method')).toBe('S256');
    expect(address.searchParams.get('state')).not.toBe(address.searchParams.get('nonce'));
  });

  it('makes a newcomer a Member with no password, then knows them by identity', async () => {
    const { service, created, recorded } = setUp();

    const first = await signIn(service, '/w/2/b/3');

    expect(first.next).toBe('/w/2/b/3');
    expect(first.result.user).toMatchObject({
      email: 'ada@example.com',
      displayName: 'Ada',
      globalRole: 'member',
      hasPassword: false,
    });
    expect(created[0]?.oidcSubject).toBe(`${provider.issuer} person-1`);
    expect(recorded.map((event) => event.action)).toEqual(['user.created']);

    provider.person = { ...provider.person, email: 'ada@elsewhere.example' };
    const again = await signIn(service);
    expect(again.result.user.id).toBe(first.result.user.id);
    expect(created).toHaveLength(1);
  });

  it('links the account that holds a verified address', async () => {
    const ada = row({ email: 'ada@example.com' });
    const { service, created, recorded } = setUp({ accounts: [ada] });

    const { result } = await signIn(service);

    expect(result.user.id).toBe(ada.id);
    expect(result.user.hasPassword).toBe(true);
    expect(ada.oidcSubject).toBe(`${provider.issuer} person-1`);
    expect(created).toEqual([]);
    expect(recorded.map((event) => event.action)).toEqual(['auth.oidc_linked', 'auth.signed_in']);
  });

  it('refuses an address that has an account and is not verified', async () => {
    provider.person = { ...provider.person, email_verified: false };
    const { service, users } = setUp({ accounts: [row({ email: 'ada@example.com' })] });

    expect(await refusal(signIn(service))).toBe('unverified');
    expect(users[0]?.oidcSubject).toBeNull();
  });

  it('gives a verified newcomer the role of the invite waiting for them, and nobody else', async () => {
    const waiting = { id: 'invite-1', globalRole: 'owner' };
    const verified = setUp({ invite: waiting });
    expect((await signIn(verified.service)).result.user.globalRole).toBe('owner');
    expect(verified.accepted).toEqual(['invite-1']);

    provider.person = { ...provider.person, email_verified: false };
    const unverified = setUp({ invite: waiting });
    expect((await signIn(unverified.service)).result.user.globalRole).toBe('member');
    expect(unverified.accepted).toEqual([]);
  });

  it('reads the address from userinfo when the ID token has none', async () => {
    provider.omitsProfileFromIdTokens = true;
    const { service } = setUp();

    const { result } = await signIn(service);

    expect(result.user.email).toBe('ada@example.com');
    expect(result.user.displayName).toBe('Ada');
  });

  it('refuses a person the provider gives no address for', async () => {
    provider.person = { sub: 'person-2' };
    expect(await refusal(signIn(setUp().service))).toBe('no_email');
  });

  it('refuses a token signed by a key the provider does not publish', async () => {
    provider.signsNextWithUnpublishedKey = true;
    const { service, created } = setUp();

    expect(await refusal(signIn(service))).toBe('unavailable');
    expect(created).toEqual([]);
  });

  it('refuses an account that is switched off', async () => {
    const inactiveUser = row({ oidcSubject: `${provider.issuer} person-1`, isActive: false });
    expect(await refusal(signIn(setUp({ accounts: [inactiveUser] }).service))).toBe('inactive');
  });

  it('takes each state once', async () => {
    const { service } = setUp();
    const query = await callbackQueryFromProvider(service);

    await service.callback(query);

    expect(await refusal(service.callback(query))).toBe('expired');
    expect(await refusal(service.callback({ code: 'x', state: 'made-up' }))).toBe('expired');
  });

  it('says cancelled when the provider sends an error back', async () => {
    const { service } = setUp();
    const { state } = await callbackQueryFromProvider(service);

    expect(await refusal(service.callback({ error: 'access_denied', state }))).toBe('cancelled');
  });

  it('is unavailable while switched off', async () => {
    expect(await refusal(setUp({ enabled: false }).service.start('/'))).toBe('unavailable');
  });
});

describe('where a sign-in ends', () => {
  it('is a path on this instance, never another site', () => {
    expect(safeNext('/w/1/b/2?x=1')).toBe('/w/1/b/2?x=1');
    expect(safeNext('//evil.example')).toBe('/');
    expect(safeNext('/\\evil.example')).toBe('/');
    expect(safeNext('https://evil.example')).toBe('/');
    expect(safeNext(undefined)).toBe('/');
  });
});
