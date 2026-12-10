import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

// Stored secrets are sealed so a database backup does not hold them in plaintext.
const VERSION = 'v1';
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

const deriveKey = (secretKey: string): Buffer => createHash('sha256').update(secretKey).digest();

export const sealSecret = (secretKey: string, plaintext: string): string => {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(secretKey), nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return `${VERSION}.${Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString('base64url')}`;
};

export const openSecret = (secretKey: string, sealed: string): string | null => {
  const [version, body] = sealed.split('.');
  if (version !== VERSION || body === undefined) return null;
  const bytes = Buffer.from(body, 'base64url');
  if (bytes.length < NONCE_BYTES + TAG_BYTES) return null;
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      deriveKey(secretKey),
      bytes.subarray(0, NONCE_BYTES),
    );
    decipher.setAuthTag(bytes.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES));
    return Buffer.concat([
      decipher.update(bytes.subarray(NONCE_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
};
