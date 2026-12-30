import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildCompactIndex,
  evaluateIPs,
  parseTimestampToSec,
  summarizeStateChanges,
} from '../lib/blocklist.js';

const SAMPLE_FEED = {
  lastUpdate: '2026-12-30 13:07:39Z',
  data: [
    // Active block on Movistar & DIGI, historical on Orange
    {
      ip: '104.16.93.114',
      isp: 'Movistar',
      description: 'Cloudflare',
      stateChanges: [
        { timestamp: '2026-12-01 10:00:00Z', state: false },
        { timestamp: '2026-12-10 20:00:00Z', state: true },
        { timestamp: '2026-12-10 22:00:00Z', state: false },
        { timestamp: '2026-12-30 12:00:00Z', state: true },
      ],
    },
    {
      ip: '104.16.93.114',
      isp: 'DIGI',
      description: 'Cloudflare',
      stateChanges: [
        { timestamp: '2026-12-30 12:05:00Z', state: true },
      ],
    },
    {
      ip: '104.16.93.114',
      isp: 'Orange',
      description: 'Cloudflare',
      stateChanges: [
        { timestamp: '2026-12-06 15:43:59Z', state: true },
        { timestamp: '2026-12-06 23:10:45Z', state: false },
      ],
    },
    // IPv6 historically blocked only
    {
      ip: '2606:4700:0020:0000:0000:0000:681A:0858',
      isp: 'Vodafone',
      description: 'Cloudflare R2',
      stateChanges: [
        { timestamp: '2026-12-12 18:59:39Z', state: true },
        { timestamp: '2026-12-12 20:39:04Z', state: false },
      ],
    },
    // Monitored but NEVER blocked (only state: false)
    {
      ip: '76.76.21.21',
      isp: 'Movistar',
      description: 'Vercel',
      stateChanges: [
        { timestamp: '2026-10-31 13:07:40Z', state: false },
      ],
    },
  ],
};

test('parseTimestampToSec parses hayahora.futbol timestamps accurately', () => {
  const sec = parseTimestampToSec('2026-12-12 18:59:39Z');
  assert.equal(sec, Math.floor(Date.parse('2026-12-12T18:59:39Z') / 1000));
  assert.equal(parseTimestampToSec('invalid'), 0);
});

test('summarizeStateChanges distinguishes active, historical, and never-blocked accurately', () => {
  const neverBlocked = summarizeStateChanges([
    { timestamp: '2026-10-31 13:07:40Z', state: false },
  ]);
  assert.equal(neverBlocked.isBlocked, 0);
  assert.equal(neverBlocked.blockCount, 0);
  assert.equal(neverBlocked.lastBlockStartSec, 0);

  // Unsorted input still produces exact chronological result
  const historical = summarizeStateChanges([
    { timestamp: '2026-12-12 20:39:04Z', state: false },
    { timestamp: '2026-12-12 18:59:39Z', state: true },
    { timestamp: '2026-12-06 15:43:59Z', state: true },
    { timestamp: '2026-12-06 23:10:45Z', state: false },
  ]);
  assert.equal(historical.isBlocked, 0);
  assert.equal(historical.blockCount, 2);
  assert.equal(historical.lastBlockStartSec, parseTimestampToSec('2026-12-12 18:59:39Z'));
  assert.equal(historical.lastBlockEndSec, parseTimestampToSec('2026-12-12 20:39:04Z'));
});

test('buildCompactIndex computes accurate globalStats and canonicalizes IPv6', () => {
  const index = buildCompactIndex(SAMPLE_FEED, { etag: '"abc"' });
  assert.equal(index.etag, '"abc"');
  assert.equal(index.globalStats.totalMonitoredIPs, 3);
  assert.equal(index.globalStats.activeBlockedIPs, 1);
  assert.equal(index.globalStats.historicalBlockedIPs, 2);
  assert.equal(index.globalStats.byISP.Movistar.activeIPs, 1);
  assert.equal(index.globalStats.byISP.DIGI.activeIPs, 1);
  assert.equal(index.globalStats.byISP.Orange.activeIPs, 0);
  assert.ok(index.ips['2606:4700:20::681a:858']);
});

test('evaluateIPs handles user ISP priority, blocked_other_isp, multi-IP, and never-blocked', () => {
  const index = buildCompactIndex(SAMPLE_FEED);

  // 1. User ISP = DIGI (actively blocking) -> status 'blocked', DIGI pinned first!
  const onDigi = evaluateIPs(index, ['104.16.93.114'], { userIsp: 'DIGI' });
  assert.equal(onDigi.status, 'blocked');
  assert.equal(onDigi.userIspStatus, 'blocked');
  assert.equal(onDigi.blockingIspCount, 2);
  assert.equal(onDigi.blockedByISPs[0].isp, 'DIGI');
  assert.equal(onDigi.blockedByISPs[0].isUserIsp, true);

  // 2. User ISP = Vodafone (NOT blocking 104.16.93.114 while Movistar/DIGI are) -> blocked_other_isp!
  const onVodafone = evaluateIPs(index, ['104.16.93.114'], { userIsp: 'Vodafone' });
  assert.equal(onVodafone.status, 'blocked_other_isp');
  assert.equal(onVodafone.userIspStatus, 'clean');
  assert.equal(onVodafone.blockingIspCount, 2);

  // 3. Multi-IP (clean IPv4 + historically blocked IPv6 in non-canonical form)
  const multi = evaluateIPs(index, ['8.8.8.8', '2606:4700:0020::681a:0858']);
  assert.equal(multi.status, 'historical');
  assert.equal(multi.historicalISPs.length, 1);
  assert.equal(multi.historicalISPs[0].isp, 'Vodafone');
  assert.deepEqual(multi.providers, ['Cloudflare R2']);

  // 4. Never-blocked monitored IP -> monitored_clean (NOT falsely historical!)
  const monitoredOnly = evaluateIPs(index, ['76.76.21.21']);
  assert.equal(monitoredOnly.status, 'monitored_clean');
  assert.equal(monitoredOnly.historicalISPs.length, 0);
  assert.deepEqual(monitoredOnly.providers, ['Vercel']);

  // 5. Completely unlisted IP -> clean
  const unlisted = evaluateIPs(index, ['1.2.3.4']);
  assert.equal(unlisted.status, 'clean');
});
