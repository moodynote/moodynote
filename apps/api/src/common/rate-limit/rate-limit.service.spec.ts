import { RateLimitService } from './rate-limit.service';

const RULE = { limit: 3, windowSeconds: 60 };

const createService = () => {
  const values = new Map<string, number>();
  const windows = new Map<string, number>();

  const redis = {
    set: (key: string, value: string | number, _ex: string, seconds: number, mode?: string) => {
      if (mode === 'NX' && values.has(key)) return Promise.resolve(null);
      values.set(key, Number(value));
      windows.set(key, seconds);
      return Promise.resolve('OK');
    },
    incr: (key: string) => {
      const next = (values.get(key) ?? 0) + 1;
      values.set(key, next);
      return Promise.resolve(next);
    },
    get: (key: string) => Promise.resolve(values.has(key) ? String(values.get(key)) : null),
    ttl: (key: string) => Promise.resolve(windows.get(key) ?? -2),
    del: (key: string) => {
      const existed = values.delete(key);
      windows.delete(key);
      return Promise.resolve(existed ? 1 : 0);
    },
  };

  return { windows, service: new RateLimitService(redis as never) };
};

describe('spending a bucket on the way in', () => {
  it('allows up to the limit and refuses after it', async () => {
    const { service } = createService();

    for (let attempt = 0; attempt < RULE.limit; attempt += 1) {
      expect((await service.hit('a', RULE)).isAllowed).toBe(true);
    }

    expect(await service.hit('a', RULE)).toEqual({ isAllowed: false, retryAfterSeconds: 60 });
  });

  it('keeps the count of one bucket out of another', async () => {
    const { service } = createService();

    await service.hit('a', RULE);
    await service.hit('a', RULE);
    await service.hit('a', RULE);

    expect((await service.hit('b', RULE)).isAllowed).toBe(true);
  });
});

describe('charging a bucket afterwards', () => {
  it('costs nothing to ask', async () => {
    const { service } = createService();

    for (let attempt = 0; attempt < 20; attempt += 1) {
      expect((await service.peek('a', RULE)).isAllowed).toBe(true);
    }
  });

  it('refuses once the failures reach the limit', async () => {
    const { service } = createService();

    for (let attempt = 0; attempt < RULE.limit; attempt += 1) {
      expect((await service.peek('a', RULE)).isAllowed).toBe(true);
      await service.penalise('a', RULE);
    }

    expect(await service.peek('a', RULE)).toEqual({ isAllowed: false, retryAfterSeconds: 60 });
  });

  it('forgets the streak when it is forgiven', async () => {
    const { service } = createService();

    await service.penalise('a', RULE);
    await service.penalise('a', RULE);
    await service.penalise('a', RULE);
    expect((await service.peek('a', RULE)).isAllowed).toBe(false);

    await service.forgive('a');

    expect((await service.peek('a', RULE)).isAllowed).toBe(true);
  });

  it('does not push the window back with each failure', async () => {
    const { windows, service } = createService();

    await service.penalise('a', RULE);
    await service.penalise('a', { limit: 3, windowSeconds: 6000 });

    expect(windows.get('rl:a')).toBe(60);
  });
});
