import { openSecret, sealSecret } from './secret-box';

const KEY = 'a-secret-key-of-the-instance-long-enough';

describe('a sealed secret', () => {
  it('opens under the key it was sealed with, to what was sealed', () => {
    const sealed = sealSecret(KEY, 'p4ssw0rd è');

    expect(sealed.startsWith('v1.')).toBe(true);
    expect(sealed).not.toContain('p4ssw0rd');
    expect(openSecret(KEY, sealed)).toBe('p4ssw0rd è');
  });

  it('is sealed differently each time', () => {
    expect(sealSecret(KEY, 'same')).not.toBe(sealSecret(KEY, 'same'));
  });

  it('does not open under another key, altered, or in a form it does not know', () => {
    const sealed = sealSecret(KEY, 'secret');
    // Changed in the middle, since a change at the end can fall in the base64 padding bits.
    const middle = Math.floor(sealed.length / 2);
    const altered = `${sealed.slice(0, middle)}${sealed[middle] === 'A' ? 'B' : 'A'}${sealed.slice(middle + 1)}`;

    expect(openSecret('another-key-entirely', sealed)).toBeNull();
    expect(openSecret(KEY, altered)).toBeNull();
    expect(openSecret(KEY, 'v2.abc')).toBeNull();
    expect(openSecret(KEY, 'v1.')).toBeNull();
  });
});
