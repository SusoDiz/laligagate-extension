import { canonicalizeIP, getIPVersion } from './ip-utils.js';

const DOH_PROVIDERS = [
  {
    name: 'Google DNS',
    buildUrl: (domain, recordType) =>
      `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${recordType}`,
    headers: { Accept: 'application/dns-json' },
  },
  {
    name: 'Cloudflare DNS',
    buildUrl: (domain, recordType) =>
      `https://1.1.1.1/dns-query?name=${encodeURIComponent(domain)}&type=${recordType}`,
    headers: { Accept: 'application/dns-json' },
  },
  {
    name: 'Quad9 DNS',
    buildUrl: (domain, recordType) =>
      `https://dns.quad9.net/dns-query?name=${encodeURIComponent(domain)}&type=${recordType}`,
    headers: { Accept: 'application/dns-json' },
  },
];

async function queryProviderRecord(provider, domain, recordType, expectedNumericType, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(provider.buildUrl(domain, recordType), {
      headers: provider.headers,
      signal: controller.signal,
    });
    if (!response.ok) return null;

    const payload = await response.json();
    if (!payload || typeof payload.Status !== 'number') return null;

    const ips = [];
    const seen = new Set();
    if (Array.isArray(payload.Answer)) {
      for (const answer of payload.Answer) {
        if (answer?.type !== expectedNumericType || !answer.data) continue;
        const ip = canonicalizeIP(answer.data);
        if (ip && !seen.has(ip)) {
          seen.add(ip);
          ips.push(ip);
        }
      }
    }

    return { ok: true, status: payload.Status, ips };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve ALL IPv4 (A) and IPv6 (AAAA) records for a domain via DoH with multi-provider fallback.
 */
export async function resolveDomainAllIPs(domain, { timeoutMs = 4500 } = {}) {
  const cleanDomain = String(domain || '').trim().toLowerCase();
  if (!cleanDomain) {
    return { ipv4: [], ipv6: [], all: [], resolver: null };
  }

  for (const provider of DOH_PROVIDERS) {
    const [resA, resAAAA] = await Promise.all([
      queryProviderRecord(provider, cleanDomain, 'A', 1, timeoutMs),
      queryProviderRecord(provider, cleanDomain, 'AAAA', 28, timeoutMs),
    ]);

    if (resA?.ok || resAAAA?.ok) {
      const ipv4 = (resA?.ips || []).filter((ip) => getIPVersion(ip) === 4);
      const ipv6 = (resAAAA?.ips || []).filter((ip) => getIPVersion(ip) === 6);
      const all = [...ipv4, ...ipv6];
      if (all.length > 0 || (resA?.status === 3 && resAAAA?.status === 3)) {
        return {
          ipv4,
          ipv6,
          all,
          resolver: provider.name,
          nxdomain: resA?.status === 3 && all.length === 0,
        };
      }
    }
  }

  return { ipv4: [], ipv6: [], all: [], resolver: null, nxdomain: false };
}
