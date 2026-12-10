import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('verifies a password against its own hash', async () => {
    const hash = await service.hash('correct horse battery staple');
    await expect(service.verify(hash, 'correct horse battery staple')).resolves.toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hash = await service.hash('correct horse battery staple');
    await expect(service.verify(hash, 'Correct horse battery staple')).resolves.toBe(false);
  });

  it('produces a different hash each time, so equal passwords are not equal ciphertext', async () => {
    const [first, second] = await Promise.all([service.hash('same'), service.hash('same')]);
    expect(first).not.toBe(second);
  });

  it('emits an argon2id hash rather than argon2i or argon2d', async () => {
    expect(await service.hash('whatever')).toMatch(/^\$argon2id\$/);
  });

  it('treats a malformed stored hash as a failed login rather than throwing', async () => {
    await expect(service.verify('not-a-hash', 'anything')).resolves.toBe(false);
    await expect(service.verify('', 'anything')).resolves.toBe(false);
  });

  it('completes the dummy verification, so an unknown email costs the same as a known one', async () => {
    await expect(service.verifyDummy('anything')).resolves.toBeUndefined();
  });
});
