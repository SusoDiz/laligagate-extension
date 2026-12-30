// Official Cloudflare IP ranges (https://www.cloudflare.com/ips-v4 and ips-v6)
export const CLOUDFLARE_IPV4_CIDRS = Object.freeze([
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
]);

export const CLOUDFLARE_IPV6_CIDRS = Object.freeze([
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
]);

export function parseIPv4ToBigInt(ip) {
  if (typeof ip !== 'string') return null;
  const trimmed = ip.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return null;

  let value = 0n;
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return null;
    const num = Number(part);
    if (num < 0 || num > 255) return null;
    value = (value << 8n) | BigInt(num);
  }
  return value;
}

export function isValidIPv4(ip) {
  return parseIPv4ToBigInt(ip) !== null;
}

export function parseIPv6ToGroups(rawIp) {
  if (typeof rawIp !== 'string') return null;
  let ip = rawIp.trim().toLowerCase();
  if (ip.startsWith('[') && ip.endsWith(']')) {
    ip = ip.slice(1, -1);
  }
  // Strip optional zone ID (e.g., %eth0)
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) {
    ip = ip.slice(0, zoneIdx);
  }
  if (!ip.includes(':')) return null;

  // Handle IPv4-embedded suffix (e.g., ::ffff:104.21.0.1)
  const lastColon = ip.lastIndexOf(':');
  const tail = ip.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseIPv4ToBigInt(tail);
    if (v4 === null) return null;
    const high = Number((v4 >> 16n) & 0xffffn).toString(16);
    const low = Number(v4 & 0xffffn).toString(16);
    ip = `${ip.slice(0, lastColon + 1)}${high}:${low}`;
  }

  const doubleColonParts = ip.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseSide = (side) => {
    if (side === '') return [];
    const tokens = side.split(':');
    const out = [];
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
      out.push(parseInt(token, 16));
    }
    return out;
  };

  if (doubleColonParts.length === 2) {
    const left = parseSide(doubleColonParts[0]);
    const right = parseSide(doubleColonParts[1]);
    if (!left || !right) return null;
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    return [...left, ...new Array(missing).fill(0), ...right];
  }

  const groups = parseSide(ip);
  if (!groups || groups.length !== 8) return null;
  return groups;
}

export function parseIPv6ToBigInt(ip) {
  const groups = parseIPv6ToGroups(ip);
  if (!groups) return null;
  let value = 0n;
  for (const g of groups) {
    value = (value << 16n) | BigInt(g);
  }
  return value;
}

export function isValidIPv6(ip) {
  return parseIPv6ToGroups(ip) !== null;
}

/**
 * RFC 5952 canonical lowercase compressed IPv6 string.
 */
export function canonicalizeIPv6(ip) {
  const groups = parseIPv6ToGroups(ip);
  if (!groups) return null;

  // Find longest run of consecutive 0s with length >= 2
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;

  for (let i = 0; i < 8; i++) {
    if (groups[i] === 0) {
      if (curStart === -1) curStart = i;
      curLen++;
      if (curLen > bestLen && curLen >= 2) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }

  const hex = groups.map((g) => g.toString(16));
  if (bestStart === -1) {
    return hex.join(':');
  }

  const left = hex.slice(0, bestStart).join(':');
  const right = hex.slice(bestStart + bestLen).join(':');
  return `${left}::${right}`;
}

export function canonicalizeIP(rawIp) {
  if (typeof rawIp !== 'string') return null;
  const trimmed = rawIp.trim();
  if (!trimmed) return null;

  if (isValidIPv4(trimmed)) {
    return trimmed;
  }

  const v6 = canonicalizeIPv6(trimmed);
  if (v6) return v6;

  return null;
}

export function getIPVersion(ip) {
  if (isValidIPv4(ip)) return 4;
  if (isValidIPv6(ip)) return 6;
  return 0;
}

function compileCidr(cidr, bits) {
  const [networkStr, prefixStr] = cidr.split('/');
  const prefix = Number(prefixStr);
  const netVal = bits === 32 ? parseIPv4ToBigInt(networkStr) : parseIPv6ToBigInt(networkStr);
  if (netVal === null || !Number.isInteger(prefix) || prefix < 0 || prefix > bits) {
    throw new Error(`Invalid CIDR: ${cidr}`);
  }
  const shift = BigInt(bits - prefix);
  return { prefix: netVal >> shift, shift };
}

const COMPILED_CF_V4 = CLOUDFLARE_IPV4_CIDRS.map((c) => compileCidr(c, 32));
const COMPILED_CF_V6 = CLOUDFLARE_IPV6_CIDRS.map((c) => compileCidr(c, 128));

export function isIPInCIDR(ip, cidr) {
  const isV6Cidr = cidr.includes(':');
  const bits = isV6Cidr ? 128 : 32;
  const ipVal = isV6Cidr ? parseIPv6ToBigInt(ip) : parseIPv4ToBigInt(ip);
  if (ipVal === null) return false;
  const { prefix, shift } = compileCidr(cidr, bits);
  return (ipVal >> shift) === prefix;
}

export function isCloudflareIP(ip) {
  const v4 = parseIPv4ToBigInt(ip);
  if (v4 !== null) {
    return COMPILED_CF_V4.some(({ prefix, shift }) => (v4 >> shift) === prefix);
  }
  const v6 = parseIPv6ToBigInt(ip);
  if (v6 !== null) {
    return COMPILED_CF_V6.some(({ prefix, shift }) => (v6 >> shift) === prefix);
  }
  return false;
}

/**
 * Inspect HTTP response headers to detect Cloudflare and other CDNs/providers.
 */
export function detectInfrastructureFromHeaders(responseHeaders = []) {
  let isCloudflare = false;
  const cfDetails = {
    rayId: null,
    pop: null,
    cacheStatus: null,
  };
  const providers = new Set();

  for (const header of responseHeaders) {
    if (!header?.name) continue;
    const name = header.name.toLowerCase();
    const value = String(header.value ?? '');
    const lowerVal = value.toLowerCase();

    if (name === 'server') {
      if (lowerVal.includes('cloudflare')) {
        isCloudflare = true;
        providers.add('Cloudflare');
      } else if (lowerVal.includes('vercel')) {
        providers.add('Vercel');
      } else if (lowerVal.includes('sucuri')) {
        providers.add('Sucuri');
      } else if (lowerVal.includes('github.com')) {
        providers.add('GitHub Pages');
      } else if (lowerVal.includes('akamaighost') || lowerVal.includes('akamai')) {
        providers.add('Akamai');
      } else if (lowerVal.includes('cloudfront')) {
        providers.add('AWS CloudFront');
      }
    }

    if (name === 'cf-ray') {
      isCloudflare = true;
      providers.add('Cloudflare');
      cfDetails.rayId = value;
      const dashIdx = value.lastIndexOf('-');
      if (dashIdx !== -1 && dashIdx < value.length - 1) {
        cfDetails.pop = value.slice(dashIdx + 1).toUpperCase();
      }
    }

    if (name === 'cf-cache-status') {
      cfDetails.cacheStatus = value;
    }

    if (name === 'x-vercel-id' || name === 'x-vercel-cache') {
      providers.add('Vercel');
    }

    if (name === 'x-amz-cf-id' || name === 'x-amz-cf-pop') {
      providers.add('AWS CloudFront');
    }

    if (name === 'x-fastly-request-id' || (name === 'x-served-by' && lowerVal.includes('cache-'))) {
      providers.add('Fastly');
    }

    if (name === 'x-sucuri-id') {
      providers.add('Sucuri');
    }

    if (name === 'x-github-request-id') {
      providers.add('GitHub Pages');
    }

    if (name === 'via' && lowerVal.includes('cloudfront')) {
      providers.add('AWS CloudFront');
    }
  }

  return {
    isCloudflare,
    cfDetails,
    providers: Array.from(providers),
  };
}

/**
 * Parse a user-supplied domain, URL, IPv4, or IPv6 for the manual checker.
 */
export function parseManualTarget(rawInput) {
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 255) return null;

  // Check bare IPv4 or IPv6 (with optional brackets)
  const directIP = canonicalizeIP(trimmed);
  if (directIP) {
    return {
      type: 'ip',
      target: directIP,
      ipVersion: getIPVersion(directIP),
    };
  }

  // Try parsing as URL or hostname
  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (!host) return null;

    // Hostname itself could be an IP (e.g. http://104.21.1.2/path or http://[2606:4700::1]/)
    const hostIP = canonicalizeIP(host);
    if (hostIP) {
      return {
        type: 'ip',
        target: hostIP,
        ipVersion: getIPVersion(hostIP),
      };
    }

    // Validate domain characters (supports IDN punycode converted by URL)
    if (!host.includes('.') || host.startsWith('.') || host.endsWith('.')) {
      return null;
    }
    if (!/^[a-z0-9.-]+$/.test(host) || host.includes('..')) {
      return null;
    }

    return {
      type: 'domain',
      target: host,
    };
  } catch {
    return null;
  }
}
