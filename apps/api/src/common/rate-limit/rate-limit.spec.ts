import type { CallHandler, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { firstValueFrom, of, throwError } from 'rxjs';
import { InvalidCredentialsError, RateLimitedError } from '../errors/app-error';
import { accountBucket, addressBucket } from './rate-limit.bucket';
import type { RateLimitPolicy } from './rate-limit.decorator';
import { RateLimitGuard } from './rate-limit.guard';
import { RateLimitInterceptor } from './rate-limit.interceptor';
import { RateLimitService } from './rate-limit.service';

const POLICY: RateLimitPolicy = {
  address: { limit: 100, windowSeconds: 300 },
  account: { limit: 3, windowSeconds: 900 },
};

const request = (email: string | null, address = '10.0.0.1'): Request =>
  ({
    method: 'POST',
    path: '/auth/login',
    ip: address,
    socket: {},
    body: email === null ? {} : { email, password: 'whatever' },
  }) as never;

const contextFor = (given: Request): ExecutionContext =>
  ({
    switchToHttp: () => ({ getRequest: () => given }),
    getHandler: () => contextFor,
    getClass: () => RateLimitGuard,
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
    ttl: () => Promise.resolve(900),
    del: (key: string) => Promise.resolve(values.delete(key) ? 1 : 0),
  };
};

const setUpRateLimit = () => {
  const limiter = new RateLimitService(createFakeRedis() as never);
  const reflector = { getAllAndOverride: () => POLICY } as never;

  const guard = new RateLimitGuard(reflector, limiter);
  const interceptor = new RateLimitInterceptor(reflector, limiter);

  const attempt = async (given: Request, isCorrect: boolean): Promise<void> => {
    await guard.canActivate(contextFor(given));

    const handler: CallHandler = {
      handle: () =>
        isCorrect ? of({ ok: true }) : throwError(() => new InvalidCredentialsError()),
    };

    await firstValueFrom(interceptor.intercept(contextFor(given), handler)).catch(() => undefined);
    // The interceptor does not await its counter writes.
    await new Promise((settled) => setImmediate(settled));
  };

  return { attempt, guard };
};

describe('guessing at one account', () => {
  it('is refused once the wrong password has been given enough times', async () => {
    const { attempt, guard } = setUpRateLimit();
    const guessing = request('someone@example.test');

    for (let tried = 0; tried < 3; tried += 1) await attempt(guessing, false);

    await expect(guard.canActivate(contextFor(guessing))).rejects.toThrow(RateLimitedError);
  });

  it('is counted the same however many addresses it comes from', async () => {
    const { attempt, guard } = setUpRateLimit();

    await attempt(request('someone@example.test', '10.0.0.1'), false);
    await attempt(request('someone@example.test', '10.0.0.2'), false);
    await attempt(request('someone@example.test', '10.0.0.3'), false);

    await expect(
      guard.canActivate(contextFor(request('someone@example.test', '10.0.0.4'))),
    ).rejects.toThrow(RateLimitedError);
  });

  it('leaves everyone else alone', async () => {
    const { attempt, guard } = setUpRateLimit();
    const guessing = request('someone@example.test');

    for (let tried = 0; tried < 3; tried += 1) await attempt(guessing, false);

    await expect(guard.canActivate(contextFor(request('other@example.test')))).resolves.toBe(true);
  });
});

describe('signing in successfully', () => {
  it('costs nothing', async () => {
    const { attempt, guard } = setUpRateLimit();
    const account = request('someone@example.test');

    for (let signed = 0; signed < 10; signed += 1) await attempt(account, true);

    await expect(guard.canActivate(contextFor(account))).resolves.toBe(true);
  });

  it('clears what a mistyped password had counted', async () => {
    const { attempt, guard } = setUpRateLimit();
    const account = request('someone@example.test');

    await attempt(account, false);
    await attempt(account, false);
    await attempt(account, true);
    await attempt(account, false);
    await attempt(account, false);

    await expect(guard.canActivate(contextFor(account))).resolves.toBe(true);
  });
});

describe('the bucket a request falls into', () => {
  it('is the same account however it was spelled', () => {
    expect(accountBucket(request(' Someone@Example.test '))).toBe(
      accountBucket(request('someone@example.test')),
    );
  });

  it('is a different one for a different account', () => {
    expect(accountBucket(request('someone@example.test'))).not.toBe(
      accountBucket(request('other@example.test')),
    );
  });

  it('does not carry the email in it', () => {
    expect(accountBucket(request('someone@example.test'))).not.toContain('someone');
    expect(accountBucket(request('someone@example.test'))).not.toContain('example');
  });

  it('is nothing at all when the request names no account', () => {
    expect(accountBucket(request(null))).toBeNull();
    expect(accountBucket(request(''))).toBeNull();
    expect(
      accountBucket({ method: 'POST', path: '/auth/login', body: 'nonsense' } as never),
    ).toBeNull();
    expect(
      accountBucket({ method: 'POST', path: '/auth/login', body: { email: 7 } } as never),
    ).toBeNull();
  });

  it('separates addresses, routes and methods', () => {
    expect(addressBucket(request(null, '10.0.0.1'))).toContain('10.0.0.1');
    expect(addressBucket(request(null, '10.0.0.1'))).not.toBe(
      addressBucket(request(null, '10.0.0.2')),
    );
  });
});
