import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EnvValidationError, envDatabaseUrl, parseEnvWith } from './env.js';

const schema = z.object({ DATABASE_URL: envDatabaseUrl });

const addressWithPassword = (password: string): string =>
  `postgres://moodynote:${password}@postgres:5432/moodynote`;

const issuesOf = (databaseUrl: string): string[] => {
  try {
    parseEnvWith(schema, { DATABASE_URL: databaseUrl });
    return [];
  } catch (error) {
    if (error instanceof EnvValidationError) return error.issues;
    throw error;
  }
};

describe('envDatabaseUrl', () => {
  it.each([
    ['letters and digits', addressWithPassword('823aa6d39969022410e8bceecfd817d5')],
    ['a percent-encoded "/"', addressWithPassword('ab%2Fcd')],
    ['"@", "+" and "=" in the password', addressWithPassword('ab@c+d=')],
    ['no credentials', 'postgres://postgres:5432/moodynote'],
    ['the long scheme and options', 'postgresql://user:secret@host/database?sslmode=require'],
    ['several hosts', 'postgres://user:secret@first:5432,second:5432/database'],
  ])('accepts an address with %s', (_, databaseUrl) => {
    expect(issuesOf(databaseUrl)).toEqual([]);
  });

  it.each([
    ['a "/" after letters', 'ab/cd'],
    ['a "/" after digits', '12/cd'],
    ['a "/" at its start', '/abcd'],
    ['a "#" after letters', 'ab#cd'],
    ['a "#" after digits', '12#cd'],
    ['a "?"', 'ab?cd'],
    ['a "%" that encodes nothing', 'ab%zz'],
  ])('refuses a password with %s and says what breaks the address', (_, password) => {
    const issues = issuesOf(addressWithPassword(password));

    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain('DATABASE_URL: is not a readable address');
    expect(issues[0]).toContain('percent-encode');
  });

  it('never repeats the address, which holds the password', () => {
    expect(issuesOf(addressWithPassword('sec/ret')).join(' ')).not.toContain('sec');
  });

  it.each(['', 'mysql://user:secret@host/database'])(
    'leaves "%s" to the checks before it',
    (databaseUrl) => {
      expect(issuesOf(databaseUrl).join(' ')).not.toContain('readable address');
    },
  );
});
