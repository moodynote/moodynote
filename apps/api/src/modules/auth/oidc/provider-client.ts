import { z } from 'zod';
import type { PublishedKey } from './id-token';

export class ProviderError extends Error {}

const REQUEST_TIMEOUT_MS = 10_000;

const discoverySchema = z.object({
  issuer: z.string(),
  authorization_endpoint: z.url(),
  token_endpoint: z.url(),
  jwks_uri: z.url(),
  userinfo_endpoint: z.url().optional(),
  token_endpoint_auth_methods_supported: z.array(z.string()).optional(),
});
export type Discovery = z.infer<typeof discoverySchema>;

const keySetSchema = z.object({ keys: z.array(z.record(z.string(), z.unknown())) });

const tokensSchema = z.object({ id_token: z.string(), access_token: z.string().optional() });
export type ProviderTokens = z.infer<typeof tokensSchema>;

const userinfoSchema = z
  .object({
    sub: z.string(),
    email: z.string().optional(),
    email_verified: z.union([z.boolean(), z.string()]).optional(),
    name: z.string().optional(),
    given_name: z.string().optional(),
    family_name: z.string().optional(),
    preferred_username: z.string().optional(),
  })
  .loose();
export type Userinfo = z.infer<typeof userinfoSchema>;

const isSameIssuer = (reported: string, configured: string) =>
  reported.replace(/\/+$/, '') === configured.replace(/\/+$/, '');

const parseResponse = async <T>(
  response: Response,
  schema: z.ZodType<T>,
  requestName: string,
): Promise<T> => {
  if (!response.ok) {
    const excerpt = (await response.text().catch(() => '')).slice(0, 200).trim();
    throw new ProviderError(
      `${requestName}: answered ${String(response.status)}${excerpt === '' ? '' : `: ${excerpt}`}`,
    );
  }
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ProviderError(`${requestName}: not what OpenID Connect sends`);
  return parsed.data;
};

const fetchWithTimeout = async (url: string, init: RequestInit = {}): Promise<Response> => {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    throw new ProviderError(
      `${new URL(url).host} did not answer: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
  }
};

// The issuer must be the one configured, or every token would be checked against the wrong name.
export const discover = async (issuerUrl: string): Promise<Discovery> => {
  const discoveryUrl = `${issuerUrl.replace(/\/+$/, '')}/.well-known/openid-configuration`;
  const discovery = await parseResponse(
    await fetchWithTimeout(discoveryUrl),
    discoverySchema,
    'Discovery',
  );
  if (!isSameIssuer(discovery.issuer, issuerUrl)) {
    throw new ProviderError(`The provider calls itself ${discovery.issuer}`);
  }
  return discovery;
};

export const publishedKeys = async (discovery: Discovery): Promise<PublishedKey[]> =>
  (await parseResponse(await fetchWithTimeout(discovery.jwks_uri), keySetSchema, 'Keys')).keys;

export const exchangeCode = async (
  discovery: Discovery,
  grant: {
    code: string;
    verifier: string;
    redirectUri: string;
    clientId: string;
    clientSecret: string;
  },
): Promise<ProviderTokens> => {
  const authMethods = discovery.token_endpoint_auth_methods_supported;
  const sendsSecretInBody =
    authMethods !== undefined &&
    !authMethods.includes('client_secret_basic') &&
    authMethods.includes('client_secret_post');
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code: grant.code,
    redirect_uri: grant.redirectUri,
    code_verifier: grant.verifier,
  });
  const headers: Record<string, string> = {
    'content-type': 'application/x-www-form-urlencoded',
    accept: 'application/json',
  };
  if (sendsSecretInBody) {
    form.set('client_id', grant.clientId);
    form.set('client_secret', grant.clientSecret);
  } else {
    const credentials = `${encodeURIComponent(grant.clientId)}:${encodeURIComponent(grant.clientSecret)}`;
    headers.authorization = `Basic ${Buffer.from(credentials).toString('base64')}`;
  }
  return parseResponse(
    await fetchWithTimeout(discovery.token_endpoint, {
      method: 'POST',
      headers,
      body: form.toString(),
    }),
    tokensSchema,
    'Token',
  );
};

export const userinfo = async (discovery: Discovery, accessToken: string): Promise<Userinfo> => {
  if (discovery.userinfo_endpoint === undefined) {
    throw new ProviderError('The provider has no userinfo endpoint');
  }
  return parseResponse(
    await fetchWithTimeout(discovery.userinfo_endpoint, {
      headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
    }),
    userinfoSchema,
    'Userinfo',
  );
};
