import { BlockList, isIPv4, isIPv6 } from 'node:net';

// Addresses a user-supplied URL may not reach, so the server cannot be aimed at its own network.
// net.BlockList also matches IPv4-mapped IPv6 forms such as ::ffff:127.0.0.1.
const blockedAddresses = new BlockList();

blockedAddresses.addSubnet('0.0.0.0', 8, 'ipv4');
blockedAddresses.addSubnet('10.0.0.0', 8, 'ipv4');
blockedAddresses.addSubnet('127.0.0.0', 8, 'ipv4');
blockedAddresses.addSubnet('172.16.0.0', 12, 'ipv4');
blockedAddresses.addSubnet('192.168.0.0', 16, 'ipv4');

blockedAddresses.addSubnet('100.64.0.0', 10, 'ipv4');

blockedAddresses.addSubnet('169.254.0.0', 16, 'ipv4');

blockedAddresses.addSubnet('192.0.0.0', 24, 'ipv4');
blockedAddresses.addSubnet('192.0.2.0', 24, 'ipv4');
blockedAddresses.addSubnet('198.18.0.0', 15, 'ipv4');
blockedAddresses.addSubnet('198.51.100.0', 24, 'ipv4');
blockedAddresses.addSubnet('203.0.113.0', 24, 'ipv4');

blockedAddresses.addSubnet('224.0.0.0', 4, 'ipv4');
blockedAddresses.addSubnet('240.0.0.0', 4, 'ipv4');

blockedAddresses.addAddress('::', 'ipv6');
blockedAddresses.addAddress('::1', 'ipv6');
blockedAddresses.addSubnet('64:ff9b::', 96, 'ipv6');
blockedAddresses.addSubnet('100::', 64, 'ipv6');
blockedAddresses.addSubnet('2001:db8::', 32, 'ipv6');
blockedAddresses.addSubnet('fc00::', 7, 'ipv6');
blockedAddresses.addSubnet('fe80::', 10, 'ipv6');
blockedAddresses.addSubnet('ff00::', 8, 'ipv6');

export const isPublicAddress = (address: string): boolean => {
  if (isIPv4(address)) return !blockedAddresses.check(address, 'ipv4');
  if (isIPv6(address)) return !blockedAddresses.check(address, 'ipv6');
  return false;
};

export const isFetchableUrl = (url: URL): boolean =>
  url.protocol === 'http:' || url.protocol === 'https:';
