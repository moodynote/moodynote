import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { request as httpRequest, type IncomingMessage, type RequestOptions } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { isFetchableUrl, isPublicAddress } from './address-policy';

export class OutboundFetchError extends Error {}

export type FetchLimits = {
  maxBytes: number;
  timeoutMs: number;
  maxRedirects: number;
  onIncomplete: 'keep' | 'fail';
};

export type FetchedResource = {
  url: URL;
  contentType: string | null;
  body: Buffer;
  isComplete: boolean;
};

const USER_AGENT = `Moodynote/${process.env.APP_VERSION ?? 'dev'}${
  process.env.PUBLIC_URL === undefined ? '' : ` (+${process.env.PUBLIC_URL})`
}`;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

type AddressFilter = (address: string) => boolean;

// Node skips a custom lookup for an IP host, so a literal address is checked before connecting.
const literalAddress = (url: URL): string | null => {
  const host = url.hostname.startsWith('[') ? url.hostname.slice(1, -1) : url.hostname;
  return isIP(host) === 0 ? null : host;
};

// Filtering inside the lookup closes DNS rebinding: the socket connects only to what this returns.
const guardedLookup =
  (allow: AddressFilter): NonNullable<RequestOptions['lookup']> =>
  (hostname, options, callback) => {
    dnsLookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
      if (error) {
        callback(error, '', 0);
        return;
      }

      const allowedAddresses = addresses.filter((entry) => allow(entry.address));
      const first = allowedAddresses[0];
      if (first === undefined) {
        callback(new OutboundFetchError(`${hostname} resolves outside the public internet`), '', 0);
        return;
      }

      if (options.all === true) callback(null, allowedAddresses);
      else callback(null, first.address, first.family);
    });
  };

const readBody = (
  response: IncomingMessage,
  { maxBytes, onIncomplete }: FetchLimits,
): Promise<Pick<FetchedResource, 'body' | 'isComplete'>> =>
  new Promise((settle, fail) => {
    const chunks: Buffer[] = [];
    let receivedBytes = 0;
    const keepWhatArrived = (isComplete: boolean) =>
      settle({ body: Buffer.concat(chunks), isComplete });

    response.on('data', (chunk: Buffer) => {
      const room = maxBytes - receivedBytes;
      if (chunk.length <= room) {
        chunks.push(chunk);
        receivedBytes += chunk.length;
        return;
      }

      if (onIncomplete === 'keep' && room > 0) chunks.push(chunk.subarray(0, room));

      response.destroy();
      if (onIncomplete === 'keep') keepWhatArrived(false);
      else fail(new OutboundFetchError(`Response exceeded ${maxBytes} bytes`));
    });

    response.on('end', () => keepWhatArrived(true));
    response.on('error', (error: Error) => {
      if (onIncomplete === 'keep' && chunks.length > 0) keepWhatArrived(false);
      else fail(error);
    });
  });

type OutgoingRequest = { method: 'GET' | 'POST'; headers: Record<string, string>; body?: Buffer };

const send = (
  target: URL,
  { method, headers, body }: OutgoingRequest,
  timeoutMs: number,
  allow: AddressFilter,
) =>
  new Promise<IncomingMessage>((settle, fail) => {
    const open = target.protocol === 'https:' ? httpsRequest : httpRequest;

    const outgoing = open(
      target,
      {
        method,
        lookup: guardedLookup(allow),
        headers: { 'user-agent': USER_AGENT, 'accept-encoding': 'identity', ...headers },
      },
      settle,
    );

    outgoing.setTimeout(timeoutMs, () => {
      outgoing.destroy(new OutboundFetchError(`No answer within ${timeoutMs}ms`));
    });

    outgoing.on('error', fail);
    outgoing.end(body);
  });

const checkTarget = (target: URL, allow: AddressFilter): void => {
  if (!isFetchableUrl(target)) {
    throw new OutboundFetchError(`${target.protocol} is not a fetchable scheme`);
  }
  const literal = literalAddress(target);
  if (literal !== null && !allow(literal)) {
    throw new OutboundFetchError(`${literal} is not on the public internet`);
  }
};

// Redirects are followed by hand so that every hop faces the same address checks.
export const fetchResource = async (
  target: URL,
  accept: string,
  limits: FetchLimits,
  allow: AddressFilter = isPublicAddress,
): Promise<FetchedResource> => {
  let current = target;

  for (let hop = 0; hop <= limits.maxRedirects; hop += 1) {
    checkTarget(current, allow);
    const response = await send(
      current,
      { method: 'GET', headers: { accept } },
      limits.timeoutMs,
      allow,
    );
    const status = response.statusCode ?? 0;
    const location = response.headers.location;

    if (REDIRECT_STATUSES.has(status) && location !== undefined) {
      response.destroy();
      current = new URL(location, current);
      continue;
    }

    if (status < 200 || status >= 300) {
      response.destroy();
      throw new OutboundFetchError(`Answered ${status}`);
    }

    return {
      url: current,
      contentType: response.headers['content-type'] ?? null,
      ...(await readBody(response, limits)),
    };
  }

  throw new OutboundFetchError(`More than ${limits.maxRedirects} redirects`);
};

export type PostedAnswer = {
  status: number;
  excerpt: string;
};

const ANSWER_EXCERPT_BYTES = 512;

// A redirect is returned, not followed, so a POST never reaches a host its owner did not name.
export const postResource = async (
  target: URL,
  outgoing: { headers: Record<string, string>; body: Buffer },
  timeoutMs: number,
  allow: AddressFilter = isPublicAddress,
): Promise<PostedAnswer> => {
  checkTarget(target, allow);
  const response = await send(
    target,
    {
      method: 'POST',
      headers: { ...outgoing.headers, 'content-length': String(outgoing.body.length) },
      body: outgoing.body,
    },
    timeoutMs,
    allow,
  );
  const { body } = await readBody(response, {
    maxBytes: ANSWER_EXCERPT_BYTES,
    timeoutMs,
    maxRedirects: 0,
    onIncomplete: 'keep',
  });
  return { status: response.statusCode ?? 0, excerpt: body.toString('utf8').trim() };
};
