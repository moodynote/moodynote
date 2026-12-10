import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { RateLimitedError } from '../errors/app-error';
import { RateLimitService } from './rate-limit.service';
import { UserRateLimitGuard, userBucket } from './user-rate-limit';

const RULE = { limit: 2, windowSeconds: 600 };

const request = (userId: string | null, board = 'board-1'): Request =>
  ({
    method: 'PUT',
    baseUrl: '',
    path: `/boards/${board}/thumbnail/light`,
    route: { path: '/boards/:boardId/thumbnail/:theme' },
    ...(userId === null ? {} : { user: { sub: userId } }),
  }) as never;

const contextFor = (given: Request): ExecutionContext =>
  ({
    switchToHttp: () => ({ getRequest: () => given }),
    getHandler: () => contextFor,
    getClass: () => UserRateLimitGuard,
  }) as never;

const createFakeRedis = () => {
  const values = new Map<string, number>();
  return {
    set: (key: string, value: string | number, _ex: string, _seconds: number, mode?: string) =>
      Promise.resolve(
        mode === 'NX' && values.has(key) ? null : (values.set(key, Number(value)), 'OK'),
      ),
    incr: (key: string) => {
      const next = (values.get(key) ?? 0) + 1;
      values.set(key, next);
      return Promise.resolve(next);
    },
    get: (key: string) => Promise.resolve(values.has(key) ? String(values.get(key)) : null),
    ttl: () => Promise.resolve(600),
    del: (key: string) => Promise.resolve(values.delete(key) ? 1 : 0),
  };
};

const guardWith = (rule: typeof RULE | undefined) =>
  new UserRateLimitGuard(
    { getAllAndOverride: () => rule } as never,
    new RateLimitService(createFakeRedis() as never),
  );

describe('a route limited per person', () => {
  it('refuses a person past the limit, across every board the route serves', async () => {
    const guard = guardWith(RULE);

    await expect(guard.canActivate(contextFor(request('ada', 'board-1')))).resolves.toBe(true);
    await expect(guard.canActivate(contextFor(request('ada', 'board-2')))).resolves.toBe(true);
    await expect(guard.canActivate(contextFor(request('ada', 'board-3')))).rejects.toBeInstanceOf(
      RateLimitedError,
    );
  });

  it('leaves everyone else their own count', async () => {
    const guard = guardWith(RULE);
    await guard.canActivate(contextFor(request('ada')));
    await guard.canActivate(contextFor(request('ada')));

    await expect(guard.canActivate(contextFor(request('grace')))).resolves.toBe(true);
  });

  it('counts nothing on a route that carries no limit, or for a request with no person', async () => {
    const unlimitedGuard = guardWith(undefined);
    for (let sent = 0; sent < 5; sent += 1) {
      await expect(unlimitedGuard.canActivate(contextFor(request('ada')))).resolves.toBe(true);
    }
    const limitedGuard = guardWith(RULE);
    for (let sent = 0; sent < 5; sent += 1) {
      await expect(limitedGuard.canActivate(contextFor(request(null)))).resolves.toBe(true);
    }
  });
});

describe('the bucket a person falls into', () => {
  it('is the route and the person, whatever board is in the path', () => {
    expect(userBucket(request('ada', 'board-1'))).toBe(
      'PUT:/boards/:boardId/thumbnail/:theme:user:ada',
    );
    expect(userBucket(request('ada', 'board-2'))).toBe(userBucket(request('ada', 'board-1')));
    expect(userBucket(request(null))).toBeNull();
  });
});
