import {
  BADGE_COLORS,
  BLOCKLIST_URL,
  BLOCK_SUSPECT_ERRORS,
  HAYAHORA_SITE_URL,
  ICON_PATHS,
  IGNORED_WEBREQUEST_ERRORS,
  MAX_RECENT_MANUAL_CHECKS,
  NOTIFICATION_COOLDOWN_MS,
  REFRESH_ALARM_NAME,
  REFRESH_INTERVAL_MINUTES,
  STORAGE_KEYS,
  formatIspName,
} from './lib/constants.js';
import {
  createDesktopNotification,
  ext,
  getLocal,
  getSession,
  getSettings,
  removeSession,
  saveSettings,
  setLocal,
  setSession,
  setTabActionUI,
} from './lib/api.js';
import { buildCompactIndex, evaluateIPs } from './lib/blocklist.js';
import { resolveDomainAllIPs } from './lib/doh.js';
import {
  canonicalizeIP,
  detectInfrastructureFromHeaders,
  isCloudflareIP,
  parseManualTarget,
} from './lib/ip-utils.js';

// Short-lived in-memory caches ONLY for deduplication within a single SW wake cycle.
// Authoritative state ALWAYS lives in chrome.storage.local / chrome.storage.session.
let memBlocklistIndex = null;
let inFlightBlocklistUpdate = null;
const tabQueues = new Map();

function withTabQueue(tabId, task) {
  const prev = tabQueues.get(tabId) || Promise.resolve();
  const next = (async () => {
    try {
      await prev;
    } catch {
      // Previous queued task error must not block subsequent tasks
    }
    try {
      return await task();
    } finally {
      if (tabQueues.get(tabId) === next) {
        tabQueues.delete(tabId);
      }
    }
  })();
  tabQueues.set(tabId, next);
  return next;
}

function tabStorageKey(tabId) {
  return `${STORAGE_KEYS.TAB_PREFIX}${tabId}`;
}

function isHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

function extractDomain(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function createEmptyTabState(url = null) {
  const web = isHttpUrl(url);
  return {
    isWebPage: web,
    url: url || null,
    domain: web ? extractDomain(url) : null,
    connectedIP: null,
    resolvedIPs: [],
    dnsResolver: null,
    dnsChecked: false,
    statusCode: null,
    isCloudflare: false,
    cfDetails: { rayId: null, pop: null, cacheStatus: null },
    headerProviders: [],
    providers: [],
    networkError: null,
    isBlockSuspectError: false,
    blockStatus: null,
    updatedAt: Date.now(),
  };
}

async function getTabState(tabId) {
  const key = tabStorageKey(tabId);
  const data = await getSession(key);
  return data?.[key] || null;
}

async function saveTabState(tabId, state) {
  const key = tabStorageKey(tabId);
  await setSession({ [key]: state });
  return state;
}

async function deleteTabState(tabId) {
  await removeSession(tabStorageKey(tabId));
}

// --- 1. BLOCKLIST LOADING, ETAG CONDITIONAL SYNC & WAVE NOTIFICATIONS ---

async function getBlocklistIndex({ allowFetch = true } = {}) {
  if (memBlocklistIndex?.v === 2) {
    return memBlocklistIndex;
  }

  const stored = await getLocal(STORAGE_KEYS.BLOCKLIST_INDEX);
  const cached = stored?.[STORAGE_KEYS.BLOCKLIST_INDEX];
  if (cached?.v === 2 && cached.ips) {
    memBlocklistIndex = cached;
    // Refresh in background if older than interval
    const ageMs = Date.now() - (cached.fetchedAt || 0);
    if (allowFetch && ageMs > REFRESH_INTERVAL_MINUTES * 60 * 1000) {
      updateBlockList({ force: false }).catch(() => {});
    }
    return cached;
  }

  if (allowFetch) {
    const result = await updateBlockList({ force: true });
    return result.index || null;
  }

  return null;
}

async function maybeNotifyWaveTransition(newIndex) {
  const settings = await getSettings();
  const prevStored = await getLocal(STORAGE_KEYS.LAST_WAVE_SNAPSHOT);
  const prevSnapshot = prevStored?.[STORAGE_KEYS.LAST_WAVE_SNAPSHOT] || null;

  const byISP = newIndex?.globalStats?.byISP || {};
  const currentSnapshot = {
    totalActiveIPs: newIndex?.globalStats?.activeBlockedIPs || 0,
    byISPActive: Object.fromEntries(
      Object.entries(byISP).map(([isp, info]) => [isp, info.activeIPs || 0]),
    ),
    updatedAt: Date.now(),
  };

  await setLocal({ [STORAGE_KEYS.LAST_WAVE_SNAPSHOT]: currentSnapshot });

  // Never notify on the very first baseline snapshot
  if (!prevSnapshot || !settings.notifyOnGlobalWave) return;

  const userIsp = settings.userIsp;
  if (userIsp) {
    const prevCount = prevSnapshot.byISPActive?.[userIsp] || 0;
    const currCount = currentSnapshot.byISPActive?.[userIsp] || 0;
    const ispLabel = formatIspName(userIsp);

    if (prevCount === 0 && currCount > 0) {
      await createDesktopNotification(`wave-start-${userIsp}`, {
        title: `#LaLigaGate: Bloqueos activos en ${ispLabel}`,
        message: `${ispLabel} ha activado bloqueos en ${currCount} IP${currCount === 1 ? '' : 's'} monitorizada${currCount === 1 ? '' : 's'}.`,
        iconPath: 'icons/cf-blocked-128.png',
      });
    } else if (prevCount > 0 && currCount === 0) {
      await createDesktopNotification(`wave-end-${userIsp}`, {
        title: `#LaLigaGate: Fin de bloqueos en ${ispLabel}`,
        message: `Ya no hay bloqueos activos registrados en ${ispLabel}.`,
        iconPath: 'icons/cf-on-128.png',
      });
    }
    return;
  }

  const prevTotal = prevSnapshot.totalActiveIPs || 0;
  const currTotal = currentSnapshot.totalActiveIPs || 0;
  const activeIsps = Object.entries(currentSnapshot.byISPActive)
    .filter(([, count]) => count > 0)
    .map(([isp]) => formatIspName(isp));

  if (prevTotal === 0 && currTotal > 0) {
    await createDesktopNotification('wave-start-global', {
      title: '#LaLigaGate: Bloqueos activos en España',
      message: `${currTotal} IP${currTotal === 1 ? '' : 's'} bloqueada${currTotal === 1 ? '' : 's'} en ${activeIsps.join(', ')}.`,
      iconPath: 'icons/cf-blocked-128.png',
    });
  } else if (prevTotal > 0 && currTotal === 0) {
    await createDesktopNotification('wave-end-global', {
      title: '#LaLigaGate: Fin de bloqueos en España',
      message: 'Ya no se detectan bloqueos activos en ninguna operadora monitorizada.',
      iconPath: 'icons/cf-on-128.png',
    });
  }
}

async function updateBlockList({ force = false } = {}) {
  if (inFlightBlocklistUpdate) {
    return inFlightBlocklistUpdate;
  }

  inFlightBlocklistUpdate = (async () => {
    const stored = await getLocal(STORAGE_KEYS.BLOCKLIST_INDEX);
    const existing = stored?.[STORAGE_KEYS.BLOCKLIST_INDEX] || memBlocklistIndex || null;

    const headers = { Accept: 'application/json' };
    if (!force && existing?.etag) {
      headers['If-None-Match'] = existing.etag;
    }

    try {
      const response = await fetch(BLOCKLIST_URL, {
        headers,
        cache: force ? 'no-cache' : 'default',
      });

      if (response.status === 304 && existing) {
        const refreshed = { ...existing, fetchedAt: Date.now() };
        memBlocklistIndex = refreshed;
        await setLocal({ [STORAGE_KEYS.BLOCKLIST_INDEX]: refreshed });
        return { ok: true, notModified: true, index: refreshed };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: `HTTP ${response.status} al consultar hayahora.futbol`,
          index: existing,
        };
      }

      const rawData = await response.json();
      const etag = response.headers.get('etag') || null;
      const index = buildCompactIndex(rawData, { etag, fetchedAt: Date.now() });

      memBlocklistIndex = index;
      await setLocal({ [STORAGE_KEYS.BLOCKLIST_INDEX]: index });
      await maybeNotifyWaveTransition(index);

      return { ok: true, notModified: false, index };
    } catch (error) {
      console.error('Error actualizando lista de bloqueos:', error);
      return {
        ok: false,
        error: error?.message || 'Error de red al actualizar lista',
        index: existing,
      };
    }
  })().finally(() => {
    inFlightBlocklistUpdate = null;
  });

  return inFlightBlocklistUpdate;
}

async function ensureRefreshAlarm() {
  try {
    const existing = await ext.alarms.get(REFRESH_ALARM_NAME);
    if (!existing || existing.periodInMinutes !== REFRESH_INTERVAL_MINUTES) {
      await ext.alarms.create(REFRESH_ALARM_NAME, {
        periodInMinutes: REFRESH_INTERVAL_MINUTES,
      });
    }
  } catch (err) {
    console.warn('Error configurando alarma de refresco:', err);
  }
}

// --- 2. ICON, BADGE, TITLE & SITE NOTIFICATIONS ---

function buildActionVisuals(tabState) {
  if (!tabState?.isWebPage) {
    return {
      iconPaths: ICON_PATHS.off,
      badgeText: '',
      badgeColor: null,
      title: '#LaLigaGate: Página interna del navegador',
    };
  }

  const bs = tabState.blockStatus;
  const domain = tabState.domain || '';

  if (bs?.status === 'blocked') {
    const ispNames = bs.blockedByISPs.map((b) => formatIspName(b.isp)).join(', ');
    return {
      iconPaths: ICON_PATHS.blocked,
      badgeText: String(bs.blockingIspCount || '!'),
      badgeColor: BADGE_COLORS.blocked,
      title: `#LaLigaGate — BLOQUEADA (${domain}) por ${ispNames}`,
    };
  }

  if (bs?.status === 'blocked_other_isp') {
    const ispNames = bs.blockedByISPs.map((b) => formatIspName(b.isp)).join(', ');
    const userLabel = formatIspName(bs.userIsp);
    return {
      iconPaths: ICON_PATHS.warning,
      badgeText: String(bs.blockingIspCount || '!'),
      badgeColor: BADGE_COLORS.otherIsp,
      title: `#LaLigaGate — Bloqueada en ${ispNames} (libre en ${userLabel})`,
    };
  }

  if (bs?.status === 'historical') {
    return {
      iconPaths: ICON_PATHS.warning,
      badgeText: '',
      badgeColor: null,
      title: `#LaLigaGate — Bloqueada históricamente (${domain}), sin bloqueo activo`,
    };
  }

  if (tabState.isCloudflare) {
    return {
      iconPaths: ICON_PATHS.on,
      badgeText: '',
      badgeColor: null,
      title: `#LaLigaGate — ${domain} usa Cloudflare (sin bloqueos activos)`,
    };
  }

  return {
    iconPaths: ICON_PATHS.off,
    badgeText: '',
    badgeColor: null,
    title: `#LaLigaGate — ${domain}: sin bloqueos detectados`,
  };
}

async function maybeNotifyBlockedTab(tabState, settings) {
  if (!settings.notifyOnBlockedSite) return;
  if (!tabState?.isWebPage || !tabState.domain) return;

  const bs = tabState.blockStatus;
  if (!bs || bs.status !== 'blocked') return;

  const cooldownKey = `${STORAGE_KEYS.NOTIF_PREFIX}${tabState.domain}`;
  const stored = await getSession(cooldownKey);
  const lastTs = stored?.[cooldownKey] || 0;
  if (Date.now() - lastTs < NOTIFICATION_COOLDOWN_MS) {
    return;
  }

  await setSession({ [cooldownKey]: Date.now() });

  const ispNames = bs.blockedByISPs.map((b) => formatIspName(b.isp)).join(', ');
  const userHighlight =
    settings.userIsp && bs.userIspStatus === 'blocked'
      ? `Tu operadora (${formatIspName(settings.userIsp)}) está bloqueando este sitio.`
      : `Bloqueada actualmente por: ${ispNames}.`;

  await createDesktopNotification(`site-blocked-${tabState.domain}`, {
    title: `#LaLigaGate: ${tabState.domain} está bloqueada`,
    message: userHighlight,
    iconPath: 'icons/cf-blocked-128.png',
  });
}

// --- 3. TAB ANALYSIS PIPELINE ---

async function analyzeTab(tabId, url, { resolveDns = false, allowNotify = false } = {}) {
  return withTabQueue(tabId, async () => {
    if (!isHttpUrl(url)) {
      const nonWeb = createEmptyTabState(url);
      await saveTabState(tabId, nonWeb);
      await setTabActionUI(tabId, buildActionVisuals(nonWeb));
      return nonWeb;
    }

    const domain = extractDomain(url);
    let state = await getTabState(tabId);
    if (!state || state.domain !== domain) {
      state = createEmptyTabState(url);
    } else {
      state = { ...state, isWebPage: true, url, domain };
    }

    const shouldResolveDns = resolveDns || (!state.connectedIP && state.resolvedIPs.length === 0);
    if (shouldResolveDns && domain) {
      const dnsResult = await resolveDomainAllIPs(domain);
      if (dnsResult.all.length > 0) {
        state.resolvedIPs = dnsResult.all;
        state.dnsResolver = dnsResult.resolver;
      }
      state.dnsChecked = true;
    }

    const ipsToCheck = [];
    if (state.connectedIP) ipsToCheck.push(state.connectedIP);
    for (const ip of state.resolvedIPs) {
      if (!ipsToCheck.includes(ip)) ipsToCheck.push(ip);
    }

    const [index, settings] = await Promise.all([
      getBlocklistIndex({ allowFetch: true }),
      getSettings(),
    ]);

    const blockStatus = evaluateIPs(index, ipsToCheck, { userIsp: settings.userIsp });

    // Combine CDN providers from HTTP headers + hayahora.futbol + Cloudflare IP CIDR ranges
    const providerSet = new Set(state.headerProviders || []);
    for (const p of blockStatus.providers || []) {
      providerSet.add(p);
    }
    let isCloudflare = Boolean(state.isCloudflare);
    if (!isCloudflare) {
      if (
        ipsToCheck.some((ip) => isCloudflareIP(ip)) ||
        (blockStatus.providers || []).some((p) => p.toLowerCase().includes('cloudflare'))
      ) {
        isCloudflare = true;
        providerSet.add('Cloudflare');
      }
    }

    state.isCloudflare = isCloudflare;
    state.providers = Array.from(providerSet);
    state.blockStatus = blockStatus;
    state.updatedAt = Date.now();

    await saveTabState(tabId, state);
    await setTabActionUI(tabId, buildActionVisuals(state));

    if (allowNotify) {
      await maybeNotifyBlockedTab(state, settings);
    }

    return state;
  });
}

async function reevaluateActiveTab() {
  try {
    const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
    if (tab?.id != null && tab.url) {
      return await analyzeTab(tab.id, tab.url, { resolveDns: false, allowNotify: false });
    }
  } catch {
    // Ignore when no active window
  }
  return null;
}

// --- 4. MANUAL CHECKER ---

async function checkManualTarget(rawQuery) {
  const parsed = parseManualTarget(rawQuery);
  if (!parsed) {
    return {
      ok: false,
      error: 'Introduce un dominio válido (ej. ejemplo.com) o una dirección IPv4/IPv6.',
    };
  }

  let ips = [];
  let dnsResolver = null;
  let nxdomain = false;

  if (parsed.type === 'ip') {
    ips = [parsed.target];
  } else {
    const dns = await resolveDomainAllIPs(parsed.target);
    ips = dns.all;
    dnsResolver = dns.resolver;
    nxdomain = Boolean(dns.nxdomain);
  }

  const [index, settings] = await Promise.all([
    getBlocklistIndex({ allowFetch: true }),
    getSettings(),
  ]);

  const blockStatus = evaluateIPs(index, ips, { userIsp: settings.userIsp });
  const providerSet = new Set(blockStatus.providers || []);
  const isCloudflare =
    ips.some((ip) => isCloudflareIP(ip)) ||
    (blockStatus.providers || []).some((p) => p.toLowerCase().includes('cloudflare'));
  if (isCloudflare) providerSet.add('Cloudflare');

  const result = {
    ok: true,
    query: parsed.target,
    targetType: parsed.type,
    ips,
    dnsResolver,
    nxdomain,
    isCloudflare,
    providers: Array.from(providerSet),
    blockStatus,
    checkedAt: Date.now(),
  };

  // Persist recent manual searches in session storage
  try {
    const stored = await getSession(STORAGE_KEYS.RECENT_CHECKS);
    const prev = Array.isArray(stored?.[STORAGE_KEYS.RECENT_CHECKS])
      ? stored[STORAGE_KEYS.RECENT_CHECKS]
      : [];
    const next = [
      { query: parsed.target, status: blockStatus.status, checkedAt: result.checkedAt },
      ...prev.filter((item) => item.query !== parsed.target),
    ].slice(0, MAX_RECENT_MANUAL_CHECKS);
    await setSession({ [STORAGE_KEYS.RECENT_CHECKS]: next });
  } catch {
    // Non-critical
  }

  return result;
}

// --- 5. TOP-LEVEL EVENT LISTENERS (MV3 COMPLIANT) ---

ext.runtime.onInstalled.addListener(async () => {
  await ensureRefreshAlarm();
  await updateBlockList({ force: true });
  await reevaluateActiveTab();
});

ext.runtime.onStartup.addListener(async () => {
  await ensureRefreshAlarm();
  await updateBlockList({ force: false });
});

ext.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === REFRESH_ALARM_NAME) {
    await updateBlockList({ force: false });
    await reevaluateActiveTab();
  }
});

// Reset tab state cleanly when a new top-level navigation begins
ext.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (details.type !== 'main_frame' || details.tabId < 0) return;
    withTabQueue(details.tabId, async () => {
      const fresh = createEmptyTabState(details.url);
      await saveTabState(details.tabId, fresh);
    });
  },
  { urls: ['http://*/*', 'https://*/*'] },
);

// Capture actual connected IP & HTTP CDN headers
ext.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.type !== 'main_frame' || details.tabId < 0) return;
    withTabQueue(details.tabId, async () => {
      const existing = (await getTabState(details.tabId)) || createEmptyTabState(details.url);
      const infra = detectInfrastructureFromHeaders(details.responseHeaders || []);
      const connectedIP = canonicalizeIP(details.ip || '') || existing.connectedIP;

      const updated = {
        ...existing,
        isWebPage: true,
        url: details.url,
        domain: extractDomain(details.url),
        connectedIP,
        statusCode: details.statusCode || null,
        isCloudflare: infra.isCloudflare,
        cfDetails: infra.cfDetails,
        headerProviders: infra.providers,
        networkError: null,
        isBlockSuspectError: false,
        updatedAt: Date.now(),
      };
      await saveTabState(details.tabId, updated);
    });
  },
  { urls: ['http://*/*', 'https://*/*'] },
  ['responseHeaders'],
);

// Detect live connection failures (e.g. TCP RST / Timeout during active LaLiga blocks!)
ext.webRequest.onErrorOccurred.addListener(
  (details) => {
    if (details.type !== 'main_frame' || details.tabId < 0) return;
    if (IGNORED_WEBREQUEST_ERRORS.has(details.error)) return;

    const suspect = BLOCK_SUSPECT_ERRORS.has(details.error);
    (async () => {
      try {
        await withTabQueue(details.tabId, async () => {
          const existing = (await getTabState(details.tabId)) || createEmptyTabState(details.url);
          const connectedIP = canonicalizeIP(details.ip || '') || existing.connectedIP;
          const updated = {
            ...existing,
            isWebPage: true,
            url: details.url,
            domain: extractDomain(details.url),
            connectedIP,
            networkError: details.error || 'NETWORK_ERROR',
            isBlockSuspectError: suspect,
            updatedAt: Date.now(),
          };
          await saveTabState(details.tabId, updated);
        });
        await analyzeTab(details.tabId, details.url, { resolveDns: true, allowNotify: true });
      } catch {
        // Ignore transient tab errors
      }
    })();
  },
  { urls: ['http://*/*', 'https://*/*'] },
);

ext.tabs.onCreated.addListener((tab) => {
  if (tab.id == null) return;
  const initial = createEmptyTabState(tab.url || tab.pendingUrl || null);
  withTabQueue(tab.id, async () => {
    await saveTabState(tab.id, initial);
    await setTabActionUI(tab.id, buildActionVisuals(initial));
  });
});

ext.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') return;
  analyzeTab(tabId, tab.url, { resolveDns: false, allowNotify: true }).catch((err) => {
    console.warn('Error analizando pestaña:', err);
  });
});

ext.tabs.onRemoved.addListener((tabId) => {
  withTabQueue(tabId, async () => {
    await deleteTabState(tabId);
  });
});

if (ext.notifications?.onClicked) {
  ext.notifications.onClicked.addListener(() => {
    ext.tabs.create({ url: HAYAHORA_SITE_URL }).catch(() => {});
  });
}

// --- 6. POPUP MESSAGING ---

ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;

  (async () => {
    try {
      switch (message.type) {
        case 'GET_POPUP_DATA': {
          await ensureRefreshAlarm();
          const [index, settings, recentStored] = await Promise.all([
            getBlocklistIndex({ allowFetch: true }),
            getSettings(),
            getSession(STORAGE_KEYS.RECENT_CHECKS),
          ]);

          let tabState = null;
          if (typeof message.tabId === 'number') {
            tabState = await getTabState(message.tabId);
            const tabUrl = message.tabUrl || null;
            const currentDomain = isHttpUrl(tabUrl) ? extractDomain(tabUrl) : null;

            // Analyze on demand if tab was already open before SW started or URL changed
            const needsAnalysis =
              !tabState ||
              (isHttpUrl(tabUrl) &&
                (!tabState.blockStatus ||
                  tabState.domain !== currentDomain ||
                  tabState.blockStatus.status === 'no_data' ||
                  tabState.blockStatus.userIsp !== settings.userIsp)) ||
              (!isHttpUrl(tabUrl) && tabState.isWebPage);

            if (needsAnalysis) {
              tabState = await analyzeTab(message.tabId, tabUrl, {
                resolveDns: false,
                allowNotify: false,
              });
            }
          }

          sendResponse({
            ok: true,
            tabState,
            globalStats: index?.globalStats || null,
            meta: {
              apiLastUpdate: index?.apiLastUpdate || null,
              apiLastUpdateSec: index?.apiLastUpdateSec || 0,
              fetchedAt: index?.fetchedAt || 0,
              hasData: Boolean(index?.ips),
            },
            settings,
            recentChecks: recentStored?.[STORAGE_KEYS.RECENT_CHECKS] || [],
          });
          break;
        }

        case 'REFRESH_BLOCKLIST': {
          const updateRes = await updateBlockList({ force: Boolean(message.force) });
          let tabState = null;
          if (typeof message.tabId === 'number') {
            tabState = await analyzeTab(message.tabId, message.tabUrl || null, {
              resolveDns: Boolean(message.resolveDns),
              allowNotify: false,
            });
          }
          const index = updateRes.index || (await getBlocklistIndex({ allowFetch: false }));
          sendResponse({
            ok: updateRes.ok,
            notModified: Boolean(updateRes.notModified),
            error: updateRes.error || null,
            tabState,
            globalStats: index?.globalStats || null,
            meta: {
              apiLastUpdate: index?.apiLastUpdate || null,
              apiLastUpdateSec: index?.apiLastUpdateSec || 0,
              fetchedAt: index?.fetchedAt || 0,
              hasData: Boolean(index?.ips),
            },
          });
          break;
        }

        case 'RESOLVE_TAB_DNS': {
          if (typeof message.tabId !== 'number' || !isHttpUrl(message.tabUrl)) {
            sendResponse({ ok: false, error: 'Pestaña no válida para resolución DNS.' });
            break;
          }
          const tabState = await analyzeTab(message.tabId, message.tabUrl, {
            resolveDns: true,
            allowNotify: false,
          });
          sendResponse({ ok: true, tabState });
          break;
        }

        case 'CHECK_MANUAL_TARGET': {
          const result = await checkManualTarget(message.query);
          const recentStored = await getSession(STORAGE_KEYS.RECENT_CHECKS);
          sendResponse({
            ...result,
            recentChecks: recentStored?.[STORAGE_KEYS.RECENT_CHECKS] || [],
          });
          break;
        }

        case 'UPDATE_SETTINGS': {
          const updated = await saveSettings(message.settings || {});
          let tabState = null;
          if (typeof message.tabId === 'number') {
            tabState = await analyzeTab(message.tabId, message.tabUrl || null, {
              resolveDns: false,
              allowNotify: false,
            });
          }
          sendResponse({ ok: true, settings: updated, tabState });
          break;
        }

        default:
          sendResponse({ ok: false, error: `Acción desconocida: ${message.type}` });
      }
    } catch (error) {
      console.error('Error procesando mensaje en background:', error);
      sendResponse({ ok: false, error: error?.message || 'Error interno' });
    }
  })();

  return true; // Keep message channel open for async response
});
