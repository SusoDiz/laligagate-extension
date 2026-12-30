import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canonicalizeIP,
  canonicalizeIPv6,
  detectInfrastructureFromHeaders,
  getIPVersion,
  isCloudflareIP,
  isValidIPv4,
  isValidIPv6,
  parseManualTarget,
} from '../lib/ip-utils.js';

test('IPv4 validation and canonicalization', () => {
  assert.equal(isValidIPv4('104.21.10.5'), true);
  assert.equal(isValidIPv4('0.0.0.0'), true);
  assert.equal(isValidIPv4('255.255.255.255'), true);
  assert.equal(isValidIPv4('256.1.1.1'), false);
  assert.equal(isValidIPv4('01.2.3.4'), false);
  assert.equal(isValidIPv4('104.21.10'), false);
  assert.equal(canonicalizeIP('  104.21.10.5  '), '104.21.10.5');
  assert.equal(getIPVersion('104.21.10.5'), 4);
});

test('IPv6 validation and RFC 5952 canonicalization', () => {
  assert.equal(isValidIPv6('2606:4700:20::681a:858'), true);
  assert.equal(
    canonicalizeIPv6('2606:4700:0020:0000:0000:0000:681A:0858'),
    '2606:4700:20::681a:858',
  );
  assert.equal(canonicalizeIP('[2606:4700:0113::0001]'), '2606:4700:113::1');
  assert.equal(canonicalizeIP('2606:4700::1%eth0'), '2606:4700::1');
  assert.equal(canonicalizeIP('::1'), '::1');
  assert.equal(canonicalizeIP('::'), '::');
  assert.equal(canonicalizeIP('2001:db8:0:1:1:1:1:1'), '2001:db8:0:1:1:1:1:1');
  assert.equal(isValidIPv6('2606::4700::1'), false);
  assert.equal(isValidIPv6('not-an-ip'), false);
  assert.equal(getIPVersion('2606:4700:20::681a:858'), 6);
});

test('Cloudflare IPv4 and IPv6 CIDR detection', () => {
  // Known Cloudflare IPv4 ranges
  assert.equal(isCloudflareIP('104.16.93.114'), true);
  assert.equal(isCloudflareIP('104.24.0.1'), true);
  assert.equal(isCloudflareIP('172.67.70.30'), true);
  assert.equal(isCloudflareIP('188.114.96.3'), true);
  assert.equal(isCloudflareIP('198.41.128.1'), true);
  assert.equal(isCloudflareIP('162.159.135.42'), true);

  // Non-Cloudflare IPv4 (including 172.80.0.1 which was wrongly listed in v1.2!)
  assert.equal(isCloudflareIP('172.80.0.1'), false);
  assert.equal(isCloudflareIP('8.8.8.8'), false);
  assert.equal(isCloudflareIP('1.1.1.1'), false);
  assert.equal(isCloudflareIP('192.168.1.1'), false);

  // Known Cloudflare IPv6 ranges
  assert.equal(isCloudflareIP('2606:4700:20::681a:858'), true);
  assert.equal(isCloudflareIP('2400:cb00:2048:1::6814:155'), true);
  assert.equal(isCloudflareIP('2a06:98c0:3600::103'), true);

  // Non-Cloudflare IPv6
  assert.equal(isCloudflareIP('2001:4860:4860::8888'), false);
  assert.equal(isCloudflareIP('::1'), false);
});

test('HTTP header CDN and Cloudflare POP detection', () => {
  const cf = detectInfrastructureFromHeaders([
    { name: 'Server', value: 'cloudflare' },
    { name: 'CF-Ray', value: '8f1234567890abcd-MAD' },
    { name: 'CF-Cache-Status', value: 'HIT' },
  ]);
  assert.equal(cf.isCloudflare, true);
  assert.equal(cf.cfDetails.rayId, '8f1234567890abcd-MAD');
  assert.equal(cf.cfDetails.pop, 'MAD');
  assert.equal(cf.cfDetails.cacheStatus, 'HIT');
  assert.deepEqual(cf.providers, ['Cloudflare']);

  const vercel = detectInfrastructureFromHeaders([
    { name: 'Server', value: 'Vercel' },
    { name: 'X-Vercel-Id', value: 'cdg1::1234' },
  ]);
  assert.equal(vercel.isCloudflare, false);
  assert.deepEqual(vercel.providers, ['Vercel']);

  const fastly = detectInfrastructureFromHeaders([
    { name: 'X-Served-By', value: 'cache-mad22051-MAD' },
  ]);
  assert.deepEqual(fastly.providers, ['Fastly']);
});

test('Manual target input parsing', () => {
  assert.deepEqual(parseManualTarget('marca.com'), { type: 'domain', target: 'marca.com' });
  assert.deepEqual(parseManualTarget('https://WWW.Example.ES/ruta?a=1'), {
    type: 'domain',
    target: 'www.example.es',
  });
  assert.deepEqual(parseManualTarget('104.21.10.5'), {
    type: 'ip',
    target: '104.21.10.5',
    ipVersion: 4,
  });
  assert.deepEqual(parseManualTarget('2606:4700:0020::681A:0858'), {
    type: 'ip',
    target: '2606:4700:20::681a:858',
    ipVersion: 6,
  });
  assert.deepEqual(parseManualTarget('http://[2606:4700::1]/test'), {
    type: 'ip',
    target: '2606:4700::1',
    ipVersion: 6,
  });
  assert.equal(parseManualTarget(''), null);
  assert.equal(parseManualTarget('not a domain!!'), null);
  assert.equal(parseManualTarget('javascript:alert(1)'), null);
  assert.equal(parseManualTarget('localhost'), null);
});
