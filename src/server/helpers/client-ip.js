import net from 'net';


/**
 * Normalizes an IP address string supplied by Node or a proxy header.
 * Converts IPv4-mapped IPv6 addresses to IPv4 and strips IPv6 zone ids.
 * @param {*} value
 * @returns {string|null}
 */
export function normalizeIpAddress(value) {
  if (typeof value !== 'string') {
    return null;
  }

  let ip = value.trim();
  if (!ip) {
    return null;
  }

  if (ip.startsWith('[')) {
    const closingBracket = ip.indexOf(']');
    if (closingBracket === -1) {
      return null;
    }
    ip = ip.slice(1, closingBracket);
  }

  const zoneIndex = ip.indexOf('%');
  if (zoneIndex !== -1) {
    ip = ip.slice(0, zoneIndex);
  }

  if (ip.toLowerCase().startsWith('::ffff:')) {
    const ipv4 = ip.slice(7);
    if (net.isIPv4(ipv4)) {
      ip = ipv4;
    }
  }

  const family = net.isIP(ip);
  if (!family) {
    return null;
  }

  return ip.toLowerCase();
}


/**
 * Builds a matcher for trusted proxy IP addresses / CIDR ranges.
 * Invalid entries are ignored.
 * @param {Array<string>} entries
 * @returns {function(string): boolean}
 */
export function createTrustedProxyMatcher(entries) {
  const blockList = new net.BlockList();
  let hasEntries = false;

  (Array.isArray(entries) ? entries : []).forEach(entry => {
    if (typeof entry !== 'string') {
      return;
    }

    const parts = entry.trim().split('/');
    if (parts.length > 2) {
      return;
    }

    const address = normalizeIpAddress(parts[0]);
    if (!address) {
      return;
    }

    const family = net.isIP(address) === 6 ? 'ipv6' : 'ipv4';
    if (parts.length === 2) {
      const prefix = Number(parts[1]);
      const maxPrefix = family === 'ipv6' ? 128 : 32;
      if (!Number.isInteger(prefix) || prefix < 0 || prefix > maxPrefix) {
        return;
      }
      blockList.addSubnet(address, prefix, family);
    } else {
      blockList.addAddress(address, family);
    }
    hasEntries = true;
  });

  if (!hasEntries) {
    return () => false;
  }

  return value => {
    const address = normalizeIpAddress(value);
    if (!address) {
      return false;
    }
    return blockList.check(address, net.isIP(address) === 6 ? 'ipv6' : 'ipv4');
  };
}


/**
 * Resolves the visitor IP, trusting X-Forwarded-For only when the direct
 * connection comes from a configured trusted proxy. Proxies append addresses
 * on the right, so walk the chain from right to left and stop at the first
 * untrusted address.
 * @param {Array<string>} trustedProxies
 * @returns {function(object): string}
 */
export function createClientIpResolver(trustedProxies) {
  const isTrustedProxy = createTrustedProxyMatcher(trustedProxies);

  return request => {
    const remoteAddress = normalizeIpAddress(
      request && request.info ? request.info.remoteAddress : null
    );

    if (!remoteAddress) {
      return 'unknown';
    }

    if (!isTrustedProxy(remoteAddress)) {
      return remoteAddress;
    }

    const forwardedHeader = request.headers ? request.headers['x-forwarded-for'] : null;
    if (!forwardedHeader) {
      return remoteAddress;
    }

    const headerText = Array.isArray(forwardedHeader)
      ? forwardedHeader.join(',')
      : forwardedHeader;
    if (typeof headerText !== 'string') {
      return remoteAddress;
    }

    const chain = headerText.split(',').map(part => part.trim()).filter(Boolean);
    if (!chain.length) {
      return remoteAddress;
    }

    let clientAddress = remoteAddress;
    for (let i = chain.length - 1; i >= 0; i--) {
      const address = normalizeIpAddress(chain[i]);
      if (!address) {
        // A malformed forwarded chain can't be trusted; use the direct peer.
        return remoteAddress;
      }
      clientAddress = address;
      if (!isTrustedProxy(address)) {
        return address;
      }
    }

    return clientAddress;
  };
}
