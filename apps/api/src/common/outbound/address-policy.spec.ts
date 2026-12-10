import { isFetchableUrl, isPublicAddress } from './address-policy';

describe('isPublicAddress', () => {
  it('allows an ordinary address on the internet', () => {
    for (const address of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700:4700::1111']) {
      expect(isPublicAddress(address)).toBe(true);
    }
  });

  it('refuses loopback and the private ranges', () => {
    for (const address of ['127.0.0.1', '127.1.2.3', '10.0.0.5', '172.16.0.1', '192.168.1.1']) {
      expect(isPublicAddress(address)).toBe(false);
    }
  });

  it('refuses the address that hands out cloud credentials', () => {
    expect(isPublicAddress('169.254.169.254')).toBe(false);
  });

  it('refuses an address just inside a boundary and allows one just outside it', () => {
    expect(isPublicAddress('172.31.255.255')).toBe(false);
    expect(isPublicAddress('172.32.0.0')).toBe(true);
    expect(isPublicAddress('100.127.255.255')).toBe(false);
    expect(isPublicAddress('100.128.0.0')).toBe(true);
  });

  it('refuses the IPv6 forms of the same places', () => {
    for (const address of ['::1', '::', 'fd00::1', 'fe80::1', 'ff02::1', '2001:db8::1']) {
      expect(isPublicAddress(address)).toBe(false);
    }
  });

  it('refuses a private address wearing an IPv6 address as a disguise', () => {
    expect(isPublicAddress('::ffff:127.0.0.1')).toBe(false);
    expect(isPublicAddress('::ffff:169.254.169.254')).toBe(false);
    expect(isPublicAddress('64:ff9b::7f00:1')).toBe(false);
  });

  it('refuses anything that is not an address, rather than guessing', () => {
    for (const value of ['localhost', 'example.com', '', '999.1.1.1', '127.0.0.1:80']) {
      expect(isPublicAddress(value)).toBe(false);
    }
  });
});

describe('isFetchableUrl', () => {
  it('takes http and https and nothing else', () => {
    expect(isFetchableUrl(new URL('https://example.com'))).toBe(true);
    expect(isFetchableUrl(new URL('http://example.com'))).toBe(true);
    expect(isFetchableUrl(new URL('file:///etc/passwd'))).toBe(false);
    expect(isFetchableUrl(new URL('ftp://example.com'))).toBe(false);
    expect(isFetchableUrl(new URL('data:text/html,hello'))).toBe(false);
  });
});
