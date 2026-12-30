import { PREFERRED_ISP_ORDER } from './constants.js';
import { canonicalizeIP } from './ip-utils.js';

/**
 * Safely parse hayahora.futbol timestamps (e.g. "2026-12-12 18:59:39Z") to Unix epoch seconds.
 */
export function parseTimestampToSec(ts) {
  if (typeof ts === 'number' && Number.isFinite(ts)) {
    return ts > 1e12 ? Math.floor(ts / 1000) : Math.floor(ts);
  }
  if (typeof ts !== 'string' || !ts.trim()) return 0;
  const normalized = ts.trim().replace(' ', 'T');
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : Math.floor(ms / 1000);
}

function sortISPs(ispList) {
  const rank = new Map(PREFERRED_ISP_ORDER.map((isp, idx) => [isp.toLowerCase(), idx]));
  return [...ispList].sort((a, b) => {
    const ra = rank.has(a.toLowerCase()) ? rank.get(a.toLowerCase()) : 999;
    const rb = rank.has(b.toLowerCase()) ? rank.get(b.toLowerCase()) : 999;
    if (ra !== rb) return ra - rb;
    return a.localeCompare(b, 'es');
  });
}

/**
 * Analyze a chronological array of stateChanges for a single (IP, ISP) record.
 */
export function summarizeStateChanges(stateChanges) {
  if (!Array.isArray(stateChanges) || stateChanges.length === 0) {
    return {
      isBlocked: 0,
      blockedSinceSec: 0,
      lastBlockStartSec: 0,
      lastBlockEndSec: 0,
      blockCount: 0,
    };
  }

  // Sort chronologically defensively
  const events = stateChanges
    .map((ev) => ({
      ts: parseTimestampToSec(ev?.timestamp),
      state: Boolean(ev?.state),
    }))
    .filter((ev) => ev.ts > 0)
    .sort((a, b) => a.ts - b.ts);

  if (events.length === 0) {
    return {
      isBlocked: 0,
      blockedSinceSec: 0,
      lastBlockStartSec: 0,
      lastBlockEndSec: 0,
      blockCount: 0,
    };
  }

  let blockCount = 0;
  let lastBlockStartSec = 0;
  let lastBlockEndSec = 0;
  let currentStreakStartSec = 0;
  let prevState = false;

  for (const ev of events) {
    if (ev.state) {
      if (!prevState) {
        blockCount++;
        currentStreakStartSec = ev.ts;
        lastBlockStartSec = ev.ts;
      }
      prevState = true;
    } else {
      if (prevState) {
        lastBlockEndSec = ev.ts;
      }
      prevState = false;
      currentStreakStartSec = 0;
    }
  }

  const last = events[events.length - 1];
  const isBlocked = last.state ? 1 : 0;

  return {
    isBlocked,
    blockedSinceSec: isBlocked ? currentStreakStartSec : 0,
    lastBlockStartSec,
    lastBlockEndSec: isBlocked ? 0 : lastBlockEndSec,
    blockCount,
  };
}

/**
 * Build a compact storage-friendly index (~600 KB vs 5.9 MB raw JSON) from hayahora.futbol data.json.
 *
 * Per-IP entry format:
 *   ips[canonicalIP] = [descIdx, [ [ispIdx, isBlocked, blockedSinceSec, lastBlockStartSec, lastBlockEndSec, blockCount], ... ]]
 */
export function buildCompactIndex(rawData, { etag = null, fetchedAt = Date.now() } = {}) {
  const ispMap = new Map();
  const isps = [];
  const descMap = new Map();
  const descs = [];

  const getIspIdx = (ispName) => {
    const clean = String(ispName || 'Desconocido').trim();
    if (!ispMap.has(clean)) {
      ispMap.set(clean, isps.length);
      isps.push(clean);
    }
    return ispMap.get(clean);
  };

  const getDescIdx = (desc) => {
    const clean = String(desc || '').trim();
    if (!descMap.has(clean)) {
      descMap.set(clean, descs.length);
      descs.push(clean);
    }
    return descMap.get(clean);
  };

  // Temporary map: ip -> { descIdx, recordsByIsp: Map<ispIdx, stateChanges[]> }
  const grouped = new Map();

  const rawEntries = Array.isArray(rawData?.data) ? rawData.data : [];
  for (const entry of rawEntries) {
    if (!entry?.ip) continue;
    const ip = canonicalizeIP(entry.ip);
    if (!ip) continue;

    const ispIdx = getIspIdx(entry.isp);
    const descIdx = getDescIdx(entry.description);

    let bucket = grouped.get(ip);
    if (!bucket) {
      bucket = { descIdx, recordsByIsp: new Map() };
      grouped.set(ip, bucket);
    } else if (descs[bucket.descIdx] === '' && descs[descIdx] !== '') {
      bucket.descIdx = descIdx;
    }

    const existing = bucket.recordsByIsp.get(ispIdx);
    const changes = Array.isArray(entry.stateChanges) ? entry.stateChanges : [];
    if (existing) {
      existing.push(...changes);
    } else {
      bucket.recordsByIsp.set(ispIdx, [...changes]);
    }
  }

  const ips = {};
  let activeBlockedIPs = 0;
  let historicalBlockedIPs = 0;

  const byISP = {};
  for (const ispName of isps) {
    byISP[ispName] = {
      activeIPs: 0,
      historicalIPs: 0,
      totalMonitored: 0,
      lastBlockStartSec: 0,
    };
  }

  for (const [ip, bucket] of grouped.entries()) {
    const compactRecords = [];
    let ipActive = false;
    let ipHistorical = false;

    for (const [ispIdx, changes] of bucket.recordsByIsp.entries()) {
      const s = summarizeStateChanges(changes);
      compactRecords.push([
        ispIdx,
        s.isBlocked,
        s.blockedSinceSec,
        s.lastBlockStartSec,
        s.lastBlockEndSec,
        s.blockCount,
      ]);

      const ispName = isps[ispIdx];
      const ispStat = byISP[ispName];
      ispStat.totalMonitored++;
      if (s.isBlocked) {
        ispStat.activeIPs++;
        ipActive = true;
      }
      if (s.blockCount > 0) {
        ispStat.historicalIPs++;
        ipHistorical = true;
      }
      if (s.lastBlockStartSec > ispStat.lastBlockStartSec) {
        ispStat.lastBlockStartSec = s.lastBlockStartSec;
      }
    }

    if (ipActive) activeBlockedIPs++;
    if (ipHistorical) historicalBlockedIPs++;

    ips[ip] = [bucket.descIdx, compactRecords];
  }

  const knownISPs = sortISPs(isps);

  return {
    v: 2,
    apiLastUpdate: rawData?.lastUpdate || null,
    apiLastUpdateSec: parseTimestampToSec(rawData?.lastUpdate),
    fetchedAt,
    etag,
    isps,
    descs,
    ips,
    globalStats: {
      totalMonitoredIPs: grouped.size,
      activeBlockedIPs,
      historicalBlockedIPs,
      knownISPs,
      byISP,
    },
  };
}

/**
 * Evaluate a single canonical IP against the compact index.
 */
export function evaluateSingleIP(index, rawIp) {
  const ip = canonicalizeIP(rawIp);
  if (!ip) return null;

  const entry = index?.ips?.[ip];
  if (!entry) {
    return {
      ip,
      inList: false,
      provider: null,
      status: 'clean',
      blockedByISPs: [],
      historicalISPs: [],
      monitoredOnlyISPs: [],
    };
  }

  const [descIdx, compactRecords] = entry;
  const provider = index.descs?.[descIdx] || null;
  const blockedByISPs = [];
  const historicalISPs = [];
  const monitoredOnlyISPs = [];

  for (const rec of compactRecords) {
    const [ispIdx, isBlocked, blockedSinceSec, lastBlockStartSec, lastBlockEndSec, blockCount] = rec;
    const isp = index.isps?.[ispIdx] || 'Desconocido';

    const detail = {
      isp,
      ip,
      provider,
      isBlocked: Boolean(isBlocked),
      blockedSinceSec,
      lastBlockStartSec,
      lastBlockEndSec,
      blockCount,
    };

    if (isBlocked) {
      blockedByISPs.push(detail);
    } else if (blockCount > 0) {
      historicalISPs.push(detail);
    } else {
      monitoredOnlyISPs.push(detail);
    }
  }

  let status = 'monitored_clean';
  if (blockedByISPs.length > 0) {
    status = 'blocked';
  } else if (historicalISPs.length > 0) {
    status = 'historical';
  }

  return {
    ip,
    inList: true,
    provider,
    status,
    blockedByISPs,
    historicalISPs,
    monitoredOnlyISPs,
  };
}

/**
 * Evaluate one or more IPs (connected + resolved IPv4/IPv6) with optional user ISP prioritization.
 */
export function evaluateIPs(index, rawIps = [], { userIsp = '' } = {}) {
  const normalizedUserIsp = String(userIsp || '').trim().toLowerCase();

  if (!index || !index.ips) {
    return {
      status: 'no_data',
      userIsp: userIsp || '',
      userIspStatus: null,
      checkedIPs: [],
      matchedIPs: [],
      providers: [],
      blockedByISPs: [],
      historicalISPs: [],
      monitoredOnlyISPs: [],
      blockingIspCount: 0,
    };
  }

  // Deduplicate canonical IPs preserving input order
  const uniqueIPs = [];
  const seen = new Set();
  for (const raw of rawIps) {
    const ip = canonicalizeIP(raw);
    if (ip && !seen.has(ip)) {
      seen.add(ip);
      uniqueIPs.push(ip);
    }
  }

  if (uniqueIPs.length === 0) {
    return {
      status: 'clean',
      userIsp: userIsp || '',
      userIspStatus: normalizedUserIsp ? 'clean' : null,
      checkedIPs: [],
      matchedIPs: [],
      providers: [],
      blockedByISPs: [],
      historicalISPs: [],
      monitoredOnlyISPs: [],
      blockingIspCount: 0,
    };
  }

  const perIP = uniqueIPs.map((ip) => evaluateSingleIP(index, ip)).filter(Boolean);
  const providers = new Set();

  // Aggregate by ISP across all checked IPs
  const blockedMap = new Map();
  const historicalMap = new Map();
  const monitoredMap = new Map();

  for (const ipResult of perIP) {
    if (ipResult.provider) providers.add(ipResult.provider);

    for (const item of ipResult.blockedByISPs) {
      const existing = blockedMap.get(item.isp);
      if (!existing) {
        blockedMap.set(item.isp, {
          isp: item.isp,
          isUserIsp: normalizedUserIsp !== '' && item.isp.toLowerCase() === normalizedUserIsp,
          ips: [item.ip],
          blockedSinceSec: item.blockedSinceSec,
          lastBlockStartSec: item.lastBlockStartSec,
          blockCount: item.blockCount,
          provider: item.provider,
        });
      } else {
        existing.ips.push(item.ip);
        if (item.blockedSinceSec && (!existing.blockedSinceSec || item.blockedSinceSec < existing.blockedSinceSec)) {
          existing.blockedSinceSec = item.blockedSinceSec;
        }
        existing.blockCount = Math.max(existing.blockCount, item.blockCount);
      }
    }

    for (const item of ipResult.historicalISPs) {
      const existing = historicalMap.get(item.isp);
      if (!existing) {
        historicalMap.set(item.isp, {
          isp: item.isp,
          isUserIsp: normalizedUserIsp !== '' && item.isp.toLowerCase() === normalizedUserIsp,
          ips: [item.ip],
          lastBlockStartSec: item.lastBlockStartSec,
          lastBlockEndSec: item.lastBlockEndSec,
          blockCount: item.blockCount,
          provider: item.provider,
        });
      } else {
        existing.ips.push(item.ip);
        if (item.lastBlockStartSec > existing.lastBlockStartSec) {
          existing.lastBlockStartSec = item.lastBlockStartSec;
          existing.lastBlockEndSec = item.lastBlockEndSec;
        }
        existing.blockCount = Math.max(existing.blockCount, item.blockCount);
      }
    }

    for (const item of ipResult.monitoredOnlyISPs) {
      if (!monitoredMap.has(item.isp)) {
        monitoredMap.set(item.isp, {
          isp: item.isp,
          isUserIsp: normalizedUserIsp !== '' && item.isp.toLowerCase() === normalizedUserIsp,
          ips: [item.ip],
        });
      } else {
        monitoredMap.get(item.isp).ips.push(item.ip);
      }
    }
  }

  // If an ISP is actively blocking at least one IP, keep it in blockedByISPs (not duplicated in historical)
  for (const isp of blockedMap.keys()) {
    historicalMap.delete(isp);
    monitoredMap.delete(isp);
  }
  for (const isp of historicalMap.keys()) {
    monitoredMap.delete(isp);
  }

  const ispOrderMap = new Map(PREFERRED_ISP_ORDER.map((isp, idx) => [isp.toLowerCase(), idx]));
  const sortRecords = (list, byMostRecent = false) =>
    list.sort((a, b) => {
      if (a.isUserIsp !== b.isUserIsp) return a.isUserIsp ? -1 : 1;
      if (byMostRecent && b.lastBlockStartSec !== a.lastBlockStartSec) {
        return b.lastBlockStartSec - a.lastBlockStartSec;
      }
      const ra = ispOrderMap.get(a.isp.toLowerCase()) ?? 999;
      const rb = ispOrderMap.get(b.isp.toLowerCase()) ?? 999;
      if (ra !== rb) return ra - rb;
      return a.isp.localeCompare(b.isp, 'es');
    });

  const blockedByISPs = sortRecords(Array.from(blockedMap.values()), false);
  const historicalISPs = sortRecords(Array.from(historicalMap.values()), true);
  const monitoredOnlyISPs = sortRecords(Array.from(monitoredMap.values()), false);

  let userIspStatus = null;
  if (normalizedUserIsp) {
    if (blockedByISPs.some((item) => item.isUserIsp)) {
      userIspStatus = 'blocked';
    } else if (historicalISPs.some((item) => item.isUserIsp)) {
      userIspStatus = 'historical';
    } else {
      userIspStatus = 'clean';
    }
  }

  let status = 'clean';
  if (blockedByISPs.length > 0) {
    if (normalizedUserIsp && userIspStatus !== 'blocked') {
      status = 'blocked_other_isp';
    } else {
      status = 'blocked';
    }
  } else if (historicalISPs.length > 0) {
    status = 'historical';
  } else if (monitoredOnlyISPs.length > 0) {
    status = 'monitored_clean';
  }

  return {
    status,
    userIsp: userIsp || '',
    userIspStatus,
    checkedIPs: uniqueIPs,
    matchedIPs: perIP,
    providers: Array.from(providers),
    blockedByISPs,
    historicalISPs,
    monitoredOnlyISPs,
    blockingIspCount: blockedByISPs.length,
  };
}
