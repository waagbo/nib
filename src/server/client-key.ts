import { isIPv6 } from 'node:net';

/**
 * What to count an address by. One subscriber usually holds a whole IPv6 /64,
 * so those count as one. An IPv4 address, also one written as IPv6, counts alone.
 */
export function clientKey(address: string): string {
  const [ip = ''] = address.split('%'); // Less the zone of a link-local address.
  if (!isIPv6(ip)) return address;

  // A URL writes every address one way: lower case, hexadecimal, the longest run of zeros as `::`.
  const written = new URL(`http://[${ip}]`).hostname.slice(1, -1);
  const [head = [], tail = []] = written.split('::').map((part) => part.split(':').filter(Boolean));
  const zeros = Array<string>(8 - head.length - tail.length).fill('0');
  const groups = [...head, ...zeros, ...tail].map((group) => parseInt(group, 16));

  const mapped = groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  if (mapped) return groups.slice(6).flatMap((group) => [group >> 8, group & 0xff]).join('.');
  return `${groups.slice(0, 4).map((group) => group.toString(16)).join(':')}::/64`;
}
