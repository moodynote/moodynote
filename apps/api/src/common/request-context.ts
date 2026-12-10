import type { UserId } from '@moodynote/shared-types';
import type { NextFunction, Request, Response } from 'express';
import { AsyncLocalStorage } from 'node:async_hooks';

export type RequestContext = { ip: string | null; userId: UserId | null };

const store = new AsyncLocalStorage<RequestContext>();

export const withRequestContext = (request: Request, _: Response, next: NextFunction): void => {
  store.run({ ip: request.ip ?? null, userId: null }, next);
};

export const requestContext = (): RequestContext => store.getStore() ?? { ip: null, userId: null };

export const setRequestUser = (userId: UserId): void => {
  const context = store.getStore();
  if (context !== undefined) context.userId = userId;
};
