import { apiErrorSchema, type ApiError, type ErrorCode } from '@moodynote/shared-types';
import type { ZodType } from 'zod';

export class ApiRequestError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: Record<string, unknown> | undefined;
  readonly correlationId: string | undefined;

  constructor(status: number, error: ApiError['error']) {
    super(error.message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = error.code;
    this.details = error.details;
    this.correlationId = error.correlationId;
  }
}

const API_BASE = '/api';

type RequestOptions<TResponse> = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  schema: ZodType<TResponse>;
  signal?: AbortSignal;
  skipRefresh?: boolean;
};

// Injected at startup rather than imported: the session module imports this one.
type TokenSource = {
  read: () => string | null;
  refresh: () => Promise<string | null>;
};

let tokenSource: TokenSource | null = null;

export const setTokenSource = (source: TokenSource): void => {
  tokenSource = source;
};

const sendJson = async (
  path: string,
  { method, body, signal }: Omit<RequestOptions<unknown>, 'schema'>,
  token: string | null,
): Promise<Response> =>
  fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });

const sendBytes = async (
  path: string,
  method: 'GET' | 'PUT' | 'POST',
  payload: Uint8Array | undefined,
  signal: AbortSignal | undefined,
  token: string | null,
): Promise<Response> =>
  fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(payload === undefined ? {} : { 'content-type': 'application/octet-stream' }),
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
    },
    body: payload === undefined ? undefined : (payload as BodyInit),
    signal,
  });

export const apiRequest = async <TResponse>(
  path: string,
  { method = 'GET', body, schema, signal, skipRefresh = false }: RequestOptions<TResponse>,
): Promise<TResponse> => {
  let response = await sendJson(path, { method, body, signal }, tokenSource?.read() ?? null);

  if (response.status === 401 && !skipRefresh && tokenSource !== null) {
    const refreshedToken = await tokenSource.refresh();
    if (refreshedToken !== null) {
      response = await sendJson(path, { method, body, signal }, refreshedToken);
    }
  }

  const responseBody: unknown = await response.json().catch(() => undefined);
  if (!response.ok) throw toRequestError(response.status, responseBody);

  return schema.parse(responseBody);
};

export const apiRequestBytes = async (
  path: string,
  {
    method = 'GET',
    payload,
    signal,
  }: {
    method?: 'GET' | 'PUT';
    payload?: Uint8Array;
    signal?: AbortSignal;
  } = {},
): Promise<Uint8Array> => {
  let response = await sendBytes(path, method, payload, signal, tokenSource?.read() ?? null);

  if (response.status === 401 && tokenSource !== null) {
    const refreshedToken = await tokenSource.refresh();
    if (refreshedToken !== null) {
      response = await sendBytes(path, method, payload, signal, refreshedToken);
    }
  }

  if (!response.ok) {
    throw toRequestError(response.status, await response.json().catch(() => undefined));
  }

  return new Uint8Array(await response.arrayBuffer());
};

export const apiUploadBytes = async <TResponse>(
  path: string,
  payload: Uint8Array,
  schema: ZodType<TResponse>,
): Promise<TResponse> => {
  let response = await sendBytes(path, 'POST', payload, undefined, tokenSource?.read() ?? null);

  if (response.status === 401 && tokenSource !== null) {
    const refreshedToken = await tokenSource.refresh();
    if (refreshedToken !== null) {
      response = await sendBytes(path, 'POST', payload, undefined, refreshedToken);
    }
  }

  const responseBody: unknown = await response.json().catch(() => undefined);
  if (!response.ok) throw toRequestError(response.status, responseBody);

  return schema.parse(responseBody);
};

export const apiUploadFile = async <TResponse>(
  path: string,
  file: Blob,
  schema: ZodType<TResponse>,
): Promise<TResponse> => {
  // The API buffers application/octet-stream bodies whole, so a file is sent as another type.
  const contentType =
    file.type === '' || file.type === 'application/octet-stream'
      ? 'application/x-moodynote-upload'
      : file.type;
  const sendFile = (token: string | null) =>
    fetch(`${API_BASE}${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'content-type': contentType,
        ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      },
      body: file,
    });

  let response = await sendFile(tokenSource?.read() ?? null);
  if (response.status === 401 && tokenSource !== null) {
    const refreshedToken = await tokenSource.refresh();
    if (refreshedToken !== null) response = await sendFile(refreshedToken);
  }

  const responseBody: unknown = await response.json().catch(() => undefined);
  if (!response.ok) throw toRequestError(response.status, responseBody);
  return schema.parse(responseBody);
};

const toRequestError = (status: number, responseBody: unknown): ApiRequestError => {
  const parsed = apiErrorSchema.safeParse(responseBody);
  return new ApiRequestError(
    status,
    parsed.success
      ? parsed.data.error
      : { code: 'INTERNAL_ERROR', message: `Request failed with status ${status}` },
  );
};
