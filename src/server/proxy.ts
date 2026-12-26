import { isIP } from 'node:net';

const rangeNames = new Set(['loopback', 'linklocal', 'uniquelocal']);

/**
 * Stops with an error unless each entry of TRUST_PROXY is a full IP address, a
 * CIDR range or a range name. The library that reads the list also accepts
 * numbers: it reads `1` as the address 0.0.0.1, which trusts no proxy.
 */
export function checkTrustProxy(value: string) {
  for (const entry of value.split(',').map((part) => part.trim())) {
    if (!rangeNames.has(entry) && !isAddressOrRange(entry)) {
      throw new Error(`TRUST_PROXY: "${entry}" is not an IP address, a CIDR range, loopback, linklocal or uniquelocal`);
    }
  }
}

function isAddressOrRange(entry: string) {
  const [, address = '', prefix] = /^([^/]*)(?:\/(\d+))?$/.exec(entry) ?? [];
  const version = isIP(address);
  if (version === 0) return false;
  return prefix === undefined || (Number(prefix) >= 1 && Number(prefix) <= (version === 4 ? 32 : 128));
}

/**
 * Some proxies write `address:port` in X-Forwarded-For. Each connection has a
 * new port, so the port must not be part of the client address.
 */
export function withoutPort(address: string) {
  const match = /^\[(.+)\](?::\d+)?$/.exec(address) ?? /^([\d.]+):\d+$/.exec(address);
  return match ? match[1]! : address;
}
