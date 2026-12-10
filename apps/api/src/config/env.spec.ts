import { EnvValidationError, parseEnv } from './env';

const VALID_ENV = {
  PUBLIC_URL: 'https://moodynote.example',
  DATABASE_URL: 'postgres://user:pass@postgres:5432/moodynote',
  REDIS_URL: 'redis://redis:6379',
  JWT_SECRET: 'a'.repeat(48),
  MOODYNOTE_SECRET_KEY: 'b'.repeat(48),
  S3_ENDPOINT: 'http://storage:9000',
  S3_BUCKET: 'moodynote',
  S3_ACCESS_KEY: 'key',
  S3_SECRET_KEY: 'secret',
};

describe('parseEnv', () => {
  it('accepts a complete configuration', () => {
    expect(() => parseEnv(VALID_ENV)).not.toThrow();
  });

  it('applies documented defaults', () => {
    const env = parseEnv(VALID_ENV);
    expect(env.NODE_ENV).toBe('development');
    expect(env.API_PORT).toBe(3000);
    expect(env.AUTO_MIGRATE_ENABLED).toBe(true);
  });

  it('names every missing variable, so a misconfigured deploy is diagnosable from one log line', () => {
    try {
      parseEnv({ PUBLIC_URL: 'https://moodynote.example' });
      throw new Error('expected parseEnv to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as Error).message).toContain('DATABASE_URL');
      expect((error as Error).message).toContain('JWT_SECRET');
    }
  });

  it('rejects a secret short enough to brute force', () => {
    expect(() => parseEnv({ ...VALID_ENV, JWT_SECRET: 'too-short' })).toThrow(EnvValidationError);
  });

  it('rejects a PUBLIC_URL that is not a url', () => {
    expect(() => parseEnv({ ...VALID_ENV, PUBLIC_URL: 'moodynote.example' })).toThrow(
      EnvValidationError,
    );
  });

  it.each([
    ['true', true],
    ['1', true],
    ['yes', true],
    ['on', true],
    ['false', false],
    ['0', false],
    ['', false],
  ])('reads AUTO_MIGRATE_ENABLED=%s as %s', (raw, expected) => {
    expect(parseEnv({ ...VALID_ENV, AUTO_MIGRATE_ENABLED: raw }).AUTO_MIGRATE_ENABLED).toBe(
      expected,
    );
  });

  it('coerces the port from its string environment value', () => {
    expect(parseEnv({ ...VALID_ENV, API_PORT: '8080' }).API_PORT).toBe(8080);
  });
});
