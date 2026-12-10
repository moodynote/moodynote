import { hash, verify } from '@node-rs/argon2';
import { Injectable } from '@nestjs/common';

// Algorithm.Argon2id, inlined: isolatedModules cannot read the library's ambient const enum.
const ARGON2ID = 2;

@Injectable()
export class PasswordService {
  // The OWASP Argon2id parameters; memoryCost is in KiB.
  private readonly options = {
    algorithm: ARGON2ID,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  } as const;

  private dummyHash: string | null = null;

  async hash(plaintext: string): Promise<string> {
    return hash(plaintext, this.options);
  }

  async verify(storedHash: string, plaintext: string): Promise<boolean> {
    try {
      return await verify(storedHash, plaintext, this.options);
    } catch {
      // A malformed or truncated hash in the database is a failed login, not a 500.
      return false;
    }
  }

  // As slow as a real check, so response time does not reveal whether an account exists.
  async verifyDummy(plaintext: string): Promise<void> {
    this.dummyHash ??= await this.hash('moodynote-timing-equalisation-placeholder');
    await this.verify(this.dummyHash, plaintext);
  }
}
