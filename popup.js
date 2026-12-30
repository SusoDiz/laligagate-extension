import { ext } from './lib/api.js';
import { DEFAULT_SETTINGS, PREFERRED_ISP_ORDER, formatIspName } from './lib/constants.js';
import { getIPVersion } from './lib/ip-utils.js';

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
const dateFmt = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const fullDateFmt = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const state = {
  tabId: null,
  tabUrl: null,
  tabState: null,
  globalStats: null,
  meta: null,
  settings: { ...DEFAULT_SETTINGS },
  recentChecks: [],
};

// --- DOM REFERENCES ---

const els = {
  announcer: document.getElementById('live-announcer'),
  brandIcon: document.getElementById('brand-icon'),
  btnRefresh: document.getElementById('btn-refresh'),
  btnForceSync: document.getElementById('btn-force-sync'),
  globalStrip: document.getElementById('global-strip'),
  globalDot: document.getElementById('global-dot'),
  globalStripText: document.getElementById('global-strip-text'),
  globalStripAge: document.getElementById('global-strip-age'),
  footerSyncStatus: document.getElementById('footer-sync-status'),

  tabs: Array.from(document.querySelectorAll('[role="tab"]')),
  panels: Array.from(document.querySelectorAll('[role="tabpanel"]')),

  // Current tab panel
  currentStatusCard: document.getElementById('current-status-card'),
  currentStatusIcon: document.getElementById('current-status-icon'),
  currentStatusTitle: document.getElementById('current-status-title'),
  currentStatusSubtitle: document.getElementById('current-status-subtitle'),
  currentErrorBanner: document.getElementById('current-error-banner'),
  currentErrorTitle: document.getElementById('current-error-title'),
  currentErrorDesc: document.getElementById('current-error-desc'),
  currentBlockedSection: document.getElementById('current-blocked-section'),
  currentBlockedList: document.getElementById('current-blocked-list'),
  currentHistoricalSection: document.getElementById('current-historical-section'),
  currentHistoricalList: document.getElementById('current-historical-list'),
  currentTechCard: document.getElementById('current-tech-card'),
  btnResolveDns: document.getElementById('btn-resolve-dns'),
  currentDomain: document.getElementById('current-domain'),
  currentInfra: document.getElementById('current-infra'),
  currentCfRayRow: document.getElementById('current-cf-ray-row'),
  currentCfRay: document.getElementById('current-cf-ray'),
  currentCfCacheRow: document.getElementById('current-cf-cache-row'),
  currentCfCache: document.getElementById('current-cf-cache'),
  currentDnsResolver: document.getElementById('current-dns-resolver'),
  currentIpList: document.getElementById('current-ip-list'),

  // Manual checker panel
  manualForm: document.getElementById('manual-form'),
  manualInput: document.getElementById('manual-input'),
  manualSubmit: document.getElementById('manual-submit'),
  manualError: document.getElementById('manual-error'),
  recentChecksSection: document.getElementById('recent-checks-section'),
  recentChecksList: document.getElementById('recent-checks-list'),
  manualResult: document.getElementById('manual-result'),
  manualStatusCard: document.getElementById('manual-status-card'),
  manualStatusIcon: document.getElementById('manual-status-icon'),
  manualStatusTitle: document.getElementById('manual-status-title'),
  manualStatusSubtitle: document.getElementById('manual-status-subtitle'),
  manualBlockedSection: document.getElementById('manual-blocked-section'),
  manualBlockedList: document.getElementById('manual-blocked-list'),
  manualHistoricalSection: document.getElementById('manual-historical-section'),
  manualHistoricalList: document.getElementById('manual-historical-list'),
  manualResolver: document.getElementById('manual-resolver'),
  manualTarget: document.getElementById('manual-target'),
  manualInfra: document.getElementById('manual-infra'),
  manualIpList: document.getElementById('manual-ip-list'),

  // Spain & Settings panel
  statActive: document.getElementById('stat-active'),
  statMonitored: document.getElementById('stat-monitored'),
  statHistorical: document.getElementById('stat-historical'),
  globalIspList: document.getElementById('global-isp-list'),
  syncMetaText: document.getElementById('sync-meta-text'),
  settingIsp: document.getElementById('setting-isp'),
  settingTheme: document.getElementById('setting-theme'),
  settingNotifySite: document.getElementById('setting-notify-site'),
  settingNotifyWave: document.getElementById('setting-notify-wave'),
};

// --- UTILITIES ---

function announce(message) {
  els.announcer.textContent = '';
  requestAnimationFrame(() => {
    els.announcer.textContent = message;
  });
}

function formatRelativeTime(epochMs) {
  if (!epochMs) return '';
  const diffSec = Math.round((epochMs - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 45) return 'hace unos segundos';
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  return rtf.format(Math.round(diffSec / 86400), 'day');
}

function formatEpochSec(sec, { full = false } = {}) {
  if (!sec) return 'Fecha desconocida';
  const d = new Date(sec * 1000);
  return full ? fullDateFmt.format(d) : dateFmt.format(d);
}

function formatDuration(startSec, endSec) {
  if (!startSec || !endSec || endSec <= startSec) return '';
  const mins = Math.max(1, Math.round((endSec - startSec) / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${h} h ${rem} min` : `${h} h`;
}

function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.setAttribute('data-theme', theme);
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

async function copyToClipboard(text, buttonEl) {
  try {
    await navigator.clipboard.writeText(text);
    const prev = buttonEl.textContent;
    buttonEl.textContent = 'Copiada';
    announce(`IP ${text} copiada al portapapeles`);
    setTimeout(() => {
      buttonEl.textContent = prev;
    }, 1400);
  } catch {
    announce('No se pudo copiar al portapapeles');
  }
}

// --- REUSABLE SAFE DOM BUILDERS (NO innerHTML!) ---

function buildIspListItem(item, { historical = false } = {}) {
  const li = document.createElement('li');
  li.className = 'isp-item';
  if (historical) li.classList.add('isp-historical');
  if (item.isUserIsp) li.classList.add('isp-user-highlight');

  const top = document.createElement('div');
  top.className = 'isp-item-top';

  const nameWrap = document.createElement('div');
  nameWrap.className = 'isp-name';
  const iconSpan = document.createElement('span');
  iconSpan.setAttribute('aria-hidden', 'true');
  iconSpan.textContent = historical ? '⏱️' : '🚫';
  const nameText = document.createElement('span');
  nameText.textContent = formatIspName(item.isp);
  nameWrap.append(iconSpan, nameText);

  if (item.isUserIsp) {
    const userBadge = document.createElement('span');
    userBadge.className = 'pill pill-user';
    userBadge.textContent = 'Tu operadora';
    nameWrap.appendChild(userBadge);
  }

  top.appendChild(nameWrap);

  if (item.blockCount > 0) {
    const countBadge = document.createElement('span');
    countBadge.className = 'pill pill-count';
    countBadge.textContent =
      item.blockCount === 1 ? '1 bloqueo' : `${item.blockCount} bloqueos`;
    top.appendChild(countBadge);
  }

  const meta = document.createElement('div');
  meta.className = 'isp-meta';
  if (historical) {
    const startStr = formatEpochSec(item.lastBlockStartSec);
    const dur = formatDuration(item.lastBlockStartSec, item.lastBlockEndSec);
    meta.textContent = dur
      ? `Último bloqueo: ${startStr} (${dur})`
      : `Último bloqueo: ${startStr}`;
  } else {
    const sinceStr = formatEpochSec(item.blockedSinceSec);
    const rel = item.blockedSinceSec ? formatRelativeTime(item.blockedSinceSec * 1000) : '';
    meta.textContent = rel
      ? `Activa desde ${sinceStr} (${rel})`
      : `Activa desde ${sinceStr}`;
  }

  li.append(top, meta);
  return li;
}

function renderIspList(containerEl, listEl, items, { historical = false } = {}) {
  listEl.replaceChildren();
  if (!items || items.length === 0) {
    containerEl.hidden = true;
    return;
  }
  const frag = document.createDocumentFragment();
  for (const item of items) {
    frag.appendChild(buildIspListItem(item, { historical }));
  }
  listEl.appendChild(frag);
  containerEl.hidden = false;
}

function renderIpList(listEl, matchedIPs = [], fallbackIps = [], connectedIP = null) {
  listEl.replaceChildren();

  const items =
    matchedIPs.length > 0
      ? matchedIPs
      : fallbackIps.map((ip) => ({ ip, status: 'clean', provider: null }));

  if (items.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'sync-meta';
    empty.textContent = 'No se pudo determinar ninguna dirección IP.';
    listEl.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const entry of items) {
    const li = document.createElement('li');
    li.className = 'ip-chip';

    const left = document.createElement('div');
    left.className = 'ip-chip-left';

    const dot = document.createElement('span');
    dot.className = 'status-dot';
    dot.setAttribute('aria-hidden', 'true');
    if (entry.status === 'blocked') dot.classList.add('dot-danger');
    else if (entry.status === 'historical') dot.classList.add('dot-warn');
    else dot.classList.add('dot-ok');

    const addr = document.createElement('span');
    addr.className = 'ip-addr';
    addr.textContent = entry.ip;
    addr.title = entry.ip;

    const verTag = document.createElement('span');
    verTag.className = 'ip-tag';
    verTag.textContent = getIPVersion(entry.ip) === 6 ? 'IPv6' : 'IPv4';

    left.append(dot, addr, verTag);

    if (connectedIP && entry.ip === connectedIP) {
      const connTag = document.createElement('span');
      connTag.className = 'ip-tag';
      connTag.textContent = 'Conexión';
      left.appendChild(connTag);
    }

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'copy-btn';
    copyBtn.textContent = 'Copiar';
    copyBtn.setAttribute('aria-label', `Copiar IP ${entry.ip}`);
    copyBtn.addEventListener('click', () => copyToClipboard(entry.ip, copyBtn));

    li.append(left, copyBtn);
    frag.appendChild(li);
  }

  listEl.appendChild(frag);
}

function renderStatusHero(cardEl, iconEl, titleEl, subtitleEl, blockStatus, { isWebPage = true, targetLabel = '' } = {}) {
  cardEl.className = 'hero-card';

  if (!isWebPage) {
    cardEl.classList.add('hero-neutral');
    iconEl.textContent = '🧭';
    titleEl.textContent = 'Página interna del navegador';
    subtitleEl.textContent = 'Abre una web HTTP/HTTPS o usa la pestaña «Comprobar» para consultar un dominio o IP.';
    return 'icons/cf-off-48.png';
  }

  if (!blockStatus || blockStatus.status === 'no_data') {
    cardEl.classList.add('hero-neutral');
    iconEl.textContent = '📡';
    titleEl.textContent = 'Sin datos de hayahora.futbol';
    subtitleEl.textContent = 'No se pudo descargar la lista de bloqueos. Pulsa actualizar para reintentar.';
    return 'icons/cf-off-48.png';
  }

  switch (blockStatus.status) {
    case 'blocked': {
      cardEl.classList.add('hero-blocked');
      iconEl.textContent = '🔴';
      const count = blockStatus.blockingIspCount;
      if (blockStatus.userIsp && blockStatus.userIspStatus === 'blocked') {
        titleEl.textContent = `Bloqueada en ${formatIspName(blockStatus.userIsp)}`;
        subtitleEl.textContent =
          count > 1
            ? `Bloqueo activo en tu operadora y ${count - 1} más en España.`
            : 'Bloqueo activo confirmado en tu operadora.';
      } else {
        titleEl.textContent = 'Actualmente bloqueada';
        subtitleEl.textContent = `Bloqueo activo detectado en ${count} operadora${count === 1 ? '' : 's'} de España.`;
      }
      return 'icons/cf-blocked-48.png';
    }

    case 'blocked_other_isp': {
      cardEl.classList.add('hero-warning');
      iconEl.textContent = '🟠';
      const count = blockStatus.blockingIspCount;
      titleEl.textContent = `Bloqueada en otros ISPs (libre en ${formatIspName(blockStatus.userIsp)})`;
      subtitleEl.textContent = `Bloqueo activo en ${count} operadora${count === 1 ? '' : 's'}, pero no figura bloqueada en ${formatIspName(blockStatus.userIsp)}.`;
      return 'icons/cf-warning-48.png';
    }

    case 'historical': {
      cardEl.classList.add('hero-warning');
      iconEl.textContent = '🟡';
      const count = blockStatus.historicalISPs.length;
      titleEl.textContent = 'Bloqueada históricamente';
      subtitleEl.textContent = `Sin bloqueo activo ahora mismo. Registró bloqueos previos en ${count} operadora${count === 1 ? '' : 's'}.`;
      return 'icons/cf-warning-48.png';
    }

    case 'monitored_clean': {
      cardEl.classList.add('hero-ok');
      iconEl.textContent = '🟢';
      titleEl.textContent = 'Sin bloqueos detectados';
      subtitleEl.textContent = 'IP monitorizada por hayahora.futbol sin bloqueos registrados.';
      return 'icons/cf-on-48.png';
    }

    default: {
      cardEl.classList.add('hero-ok');
      iconEl.textContent = '✅';
      titleEl.textContent = 'Sin bloqueos detectados';
      subtitleEl.textContent = targetLabel
        ? `${targetLabel} no figura en las IPs bloqueadas actualmente.`
        : 'La IP actual no figura bloqueada en hayahora.futbol.';
      return 'icons/cf-off-48.png';
    }
  }
}

// --- VIEW RENDERERS ---

function renderGlobalStrip() {
  const stats = state.globalStats;
  const meta = state.meta;

  els.globalStrip.classList.remove('strip-active');
  els.globalDot.className = 'status-dot';

  if (!stats) {
    els.globalDot.classList.add('dot-neutral');
    els.globalStripText.textContent = 'Sin conexión con hayahora.futbol';
    els.globalStripAge.textContent = '';
    return;
  }

  const userIsp = state.settings.userIsp;
  const activeTotal = stats.activeBlockedIPs || 0;
  const userIspActive = userIsp ? stats.byISP?.[userIsp]?.activeIPs || 0 : 0;

  if (userIsp && userIspActive > 0) {
    els.globalStrip.classList.add('strip-active');
    els.globalDot.classList.add('dot-danger');
    els.globalStripText.textContent = `Bloqueos activos en ${formatIspName(userIsp)}: ${userIspActive} IP${userIspActive === 1 ? '' : 's'}`;
  } else if (activeTotal > 0) {
    els.globalStrip.classList.add('strip-active');
    els.globalDot.classList.add('dot-danger');
    const activeIsps = Object.values(stats.byISP || {}).filter((s) => s.activeIPs > 0).length;
    els.globalStripText.textContent = `Bloqueos activos en España: ${activeTotal} IPs (${activeIsps} ISPs)`;
  } else {
    els.globalDot.classList.add('dot-ok');
    els.globalStripText.textContent = userIsp
      ? `Sin bloqueos activos en España ni en ${formatIspName(userIsp)}`
      : 'Sin bloqueos activos ahora en España';
  }

  const relTime = meta?.fetchedAt ? formatRelativeTime(meta.fetchedAt) : '';
  els.globalStripAge.textContent = relTime;
  els.footerSyncStatus.textContent = relTime ? `Sync: ${relTime}` : 'Refresco cada 5 min';
}

function renderCurrentTab() {
  const ts = state.tabState;
  const isWeb = Boolean(ts?.isWebPage);
  const bs = ts?.blockStatus || null;

  const iconPath = renderStatusHero(
    els.currentStatusCard,
    els.currentStatusIcon,
    els.currentStatusTitle,
    els.currentStatusSubtitle,
    bs,
    { isWebPage: isWeb, targetLabel: ts?.domain || '' },
  );

  // Match header icon to actual Cloudflare / block state
  if (isWeb && bs?.status === 'clean' && ts?.isCloudflare) {
    els.brandIcon.src = 'icons/cf-on-48.png';
  } else {
    els.brandIcon.src = iconPath;
  }

  // Network error alert
  if (isWeb && ts?.networkError) {
    els.currentErrorBanner.hidden = false;
    els.currentErrorTitle.textContent = `Fallo de conexión (${ts.networkError})`;
    if (bs?.status === 'blocked' || bs?.status === 'blocked_other_isp') {
      els.currentErrorDesc.textContent =
        'El error de red coincide con un bloqueo activo de LaLiga en las IPs de este dominio.';
    } else if (ts.isBlockSuspectError) {
      els.currentErrorDesc.textContent =
        'Este tipo de corte suele ocurrir durante bloqueos por IP/SNI, aunque la IP no figure aún como bloqueada.';
    } else {
      els.currentErrorDesc.textContent = 'No se pudo completar la carga de la página.';
    }
  } else {
    els.currentErrorBanner.hidden = true;
  }

  if (!isWeb) {
    els.currentBlockedSection.hidden = true;
    els.currentHistoricalSection.hidden = true;
    els.currentTechCard.hidden = true;
    return;
  }

  renderIspList(els.currentBlockedSection, els.currentBlockedList, bs?.blockedByISPs || [], {
    historical: false,
  });
  renderIspList(els.currentHistoricalSection, els.currentHistoricalList, bs?.historicalISPs || [], {
    historical: true,
  });

  // Technical details card
  els.currentTechCard.hidden = false;
  els.currentDomain.textContent = ts.domain || '-';

  const providers = ts.providers?.length ? ts.providers : [];
  if (providers.length > 0) {
    els.currentInfra.textContent = providers.join(' · ');
  } else {
    els.currentInfra.textContent = ts.isCloudflare ? 'Cloudflare' : 'Estándar (sin CDN detectado)';
  }

  if (ts.cfDetails?.rayId) {
    els.currentCfRayRow.hidden = false;
    els.currentCfRay.textContent = ts.cfDetails.pop
      ? `${ts.cfDetails.rayId} (${ts.cfDetails.pop})`
      : ts.cfDetails.rayId;
  } else {
    els.currentCfRayRow.hidden = true;
  }

  if (ts.cfDetails?.cacheStatus) {
    els.currentCfCacheRow.hidden = false;
    els.currentCfCache.textContent = ts.cfDetails.cacheStatus;
  } else {
    els.currentCfCacheRow.hidden = true;
  }

  if (ts.dnsResolver) {
    els.currentDnsResolver.hidden = false;
    els.currentDnsResolver.textContent = `DNS: ${ts.dnsResolver}`;
  } else {
    els.currentDnsResolver.hidden = true;
  }

  els.btnResolveDns.hidden = Boolean(ts.dnsChecked);
  renderIpList(
    els.currentIpList,
    bs?.matchedIPs || [],
    bs?.checkedIPs || [],
    ts.connectedIP || null,
  );
}

function renderRecentChecks() {
  els.recentChecksList.replaceChildren();
  const items = state.recentChecks || [];
  if (items.length === 0) {
    els.recentChecksSection.hidden = true;
    return;
  }

  const frag = document.createDocumentFragment();
  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'recent-chip';

    const dot = document.createElement('span');
    dot.className = 'status-dot';
    dot.setAttribute('aria-hidden', 'true');
    if (item.status === 'blocked') dot.classList.add('dot-danger');
    else if (item.status === 'blocked_other_isp' || item.status === 'historical') {
      dot.classList.add('dot-warn');
    } else {
      dot.classList.add('dot-ok');
    }

    const label = document.createElement('span');
    label.textContent = item.query;

    btn.append(dot, label);
    btn.addEventListener('click', () => {
      els.manualInput.value = item.query;
      runManualCheck(item.query);
    });
    frag.appendChild(btn);
  }

  els.recentChecksList.appendChild(frag);
  els.recentChecksSection.hidden = false;
}

function renderManualResult(res) {
  els.manualResult.hidden = false;

  if (res.nxdomain || (res.targetType === 'domain' && res.ips.length === 0)) {
    els.manualStatusCard.className = 'hero-card hero-neutral';
    els.manualStatusIcon.textContent = '❓';
    els.manualStatusTitle.textContent = res.nxdomain
      ? 'Dominio no encontrado (NXDOMAIN)'
      : 'Sin registros DNS A/AAAA';
    els.manualStatusSubtitle.textContent = `No se obtuvieron IPs para ${res.query}.`;
  } else {
    renderStatusHero(
      els.manualStatusCard,
      els.manualStatusIcon,
      els.manualStatusTitle,
      els.manualStatusSubtitle,
      res.blockStatus,
      { isWebPage: true, targetLabel: res.query },
    );
  }

  renderIspList(
    els.manualBlockedSection,
    els.manualBlockedList,
    res.blockStatus?.blockedByISPs || [],
    { historical: false },
  );
  renderIspList(
    els.manualHistoricalSection,
    els.manualHistoricalList,
    res.blockStatus?.historicalISPs || [],
    { historical: true },
  );

  els.manualTarget.textContent = res.query;
  els.manualInfra.textContent =
    res.providers?.length > 0
      ? res.providers.join(' · ')
      : res.isCloudflare
        ? 'Cloudflare'
        : 'Sin CDN detectado';

  if (res.dnsResolver) {
    els.manualResolver.hidden = false;
    els.manualResolver.textContent = `DNS: ${res.dnsResolver}`;
  } else {
    els.manualResolver.hidden = true;
  }

  renderIpList(els.manualIpList, res.blockStatus?.matchedIPs || [], res.ips || []);
}

function renderSpainAndSettings() {
  const stats = state.globalStats;
  const meta = state.meta;
  const userIsp = state.settings.userIsp;

  els.statActive.textContent = String(stats?.activeBlockedIPs ?? 0);
  els.statMonitored.textContent = String(stats?.totalMonitoredIPs ?? 0);
  els.statHistorical.textContent = String(stats?.historicalBlockedIPs ?? 0);

  // ISP breakdown list
  els.globalIspList.replaceChildren();
  const knownISPs = stats?.knownISPs?.length ? stats.knownISPs : PREFERRED_ISP_ORDER;

  const frag = document.createDocumentFragment();
  for (const isp of knownISPs) {
    const info = stats?.byISP?.[isp] || { activeIPs: 0, totalMonitored: 0, lastBlockStartSec: 0 };
    const isUser = userIsp && isp.toLowerCase() === userIsp.toLowerCase();

    const li = document.createElement('li');
    li.className = 'global-isp-row';
    if (isUser) li.classList.add('is-user');

    const left = document.createElement('div');
    left.className = 'global-isp-left';

    const titleLine = document.createElement('div');
    titleLine.className = 'isp-name';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = formatIspName(isp);
    titleLine.appendChild(nameSpan);
    if (isUser) {
      const tag = document.createElement('span');
      tag.className = 'pill pill-user';
      tag.textContent = 'Tu ISP';
      titleLine.appendChild(tag);
    }

    const sub = document.createElement('span');
    sub.className = 'global-isp-sub';
    sub.textContent = info.lastBlockStartSec
      ? `Último bloqueo: ${formatEpochSec(info.lastBlockStartSec)}`
      : `${info.totalMonitored} IPs monitorizadas`;

    left.append(titleLine, sub);

    const badge = document.createElement('span');
    badge.className = info.activeIPs > 0 ? 'pill pill-danger' : 'pill pill-ok';
    badge.textContent =
      info.activeIPs > 0 ? `${info.activeIPs} bloqueadas` : 'Sin bloqueos';

    li.append(left, badge);
    frag.appendChild(li);
  }
  els.globalIspList.appendChild(frag);

  if (meta?.apiLastUpdateSec || meta?.fetchedAt) {
    const apiPart = meta.apiLastUpdateSec
      ? `API: ${formatEpochSec(meta.apiLastUpdateSec, { full: true })}`
      : '';
    const fetchPart = meta.fetchedAt ? `Comprobado ${formatRelativeTime(meta.fetchedAt)}` : '';
    els.syncMetaText.textContent = [apiPart, fetchPart].filter(Boolean).join(' · ');
  } else {
    els.syncMetaText.textContent = 'Sin datos sincronizados todavía.';
  }

  // Populate ISP selector preserving current value
  els.settingIsp.replaceChildren();
  const defaultOpt = document.createElement('option');
  defaultOpt.value = '';
  defaultOpt.textContent = 'Todas las operadoras';
  els.settingIsp.appendChild(defaultOpt);

  for (const isp of knownISPs) {
    const opt = document.createElement('option');
    opt.value = isp;
    opt.textContent = formatIspName(isp);
    els.settingIsp.appendChild(opt);
  }
  els.settingIsp.value = state.settings.userIsp || '';
  els.settingTheme.value = state.settings.theme || 'auto';
  els.settingNotifySite.checked = Boolean(state.settings.notifyOnBlockedSite);
  els.settingNotifyWave.checked = Boolean(state.settings.notifyOnGlobalWave);
}

// --- TABS (FULL ARIA KEYBOARD NAVIGATION) ---

function activateTab(tabId, { moveFocus = false } = {}) {
  for (const tab of els.tabs) {
    const selected = tab.id === tabId;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected && moveFocus) {
      tab.focus();
    }
  }
  for (const panel of els.panels) {
    const matches = panel.getAttribute('aria-labelledby') === tabId;
    panel.hidden = !matches;
  }
}

function initTabs() {
  els.tabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => activateTab(tab.id));
    tab.addEventListener('keydown', (e) => {
      let nextIdx = null;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % els.tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + els.tabs.length) % els.tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = els.tabs.length - 1;

      if (nextIdx !== null) {
        e.preventDefault();
        activateTab(els.tabs[nextIdx].id, { moveFocus: true });
      }
    });
  });

  els.globalStrip.addEventListener('click', () => {
    activateTab('tab-spain', { moveFocus: true });
  });
}

// --- ACTIONS ---

async function handleRefresh({ force = true } = {}) {
  els.btnRefresh.classList.add('is-spinning');
  els.btnRefresh.disabled = true;
  els.btnForceSync.disabled = true;

  try {
    const res = await ext.runtime.sendMessage({
      type: 'REFRESH_BLOCKLIST',
      force,
      tabId: state.tabId,
      tabUrl: state.tabUrl,
    });
    if (res) {
      if (res.tabState) state.tabState = res.tabState;
      if (res.globalStats) state.globalStats = res.globalStats;
      if (res.meta) state.meta = res.meta;
      renderAll();
      announce(res.ok ? 'Lista de bloqueos actualizada' : res.error || 'Error al actualizar');
    }
  } catch (err) {
    announce('Error de comunicación al actualizar');
    console.warn(err);
  } finally {
    els.btnRefresh.classList.remove('is-spinning');
    els.btnRefresh.disabled = false;
    els.btnForceSync.disabled = false;
  }
}

async function handleResolveTabDns() {
  els.btnResolveDns.disabled = true;
  els.btnResolveDns.textContent = 'Resolviendo...';
  try {
    const res = await ext.runtime.sendMessage({
      type: 'RESOLVE_TAB_DNS',
      tabId: state.tabId,
      tabUrl: state.tabUrl,
    });
    if (res?.ok && res.tabState) {
      state.tabState = res.tabState;
      renderCurrentTab();
      announce('Resolución DNS completada');
    }
  } finally {
    els.btnResolveDns.disabled = false;
    els.btnResolveDns.textContent = 'Resolver DNS (IPv4/IPv6)';
  }
}

async function runManualCheck(query) {
  const clean = String(query || '').trim();
  els.manualError.hidden = true;
  els.manualInput.removeAttribute('aria-invalid');

  if (!clean) {
    els.manualError.textContent = 'Introduce un dominio, URL o dirección IP.';
    els.manualError.hidden = false;
    els.manualInput.setAttribute('aria-invalid', 'true');
    els.manualInput.focus();
    return;
  }

  els.manualSubmit.disabled = true;
  els.manualSubmit.textContent = 'Buscando...';

  try {
    const res = await ext.runtime.sendMessage({
      type: 'CHECK_MANUAL_TARGET',
      query: clean,
    });

    if (!res?.ok) {
      els.manualError.textContent = res?.error || 'No se pudo comprobar el objetivo.';
      els.manualError.hidden = false;
      els.manualInput.setAttribute('aria-invalid', 'true');
      return;
    }

    if (Array.isArray(res.recentChecks)) {
      state.recentChecks = res.recentChecks;
      renderRecentChecks();
    }
    renderManualResult(res);
    announce(`Comprobación completada para ${res.query}`);
  } catch {
    els.manualError.textContent = 'Error interno al realizar la comprobación.';
    els.manualError.hidden = false;
  } finally {
    els.manualSubmit.disabled = false;
    els.manualSubmit.textContent = 'Comprobar';
  }
}

async function handleSettingsChange(partial) {
  if (partial.theme) {
    applyTheme(partial.theme);
  }
  const res = await ext.runtime.sendMessage({
    type: 'UPDATE_SETTINGS',
    settings: partial,
    tabId: state.tabId,
    tabUrl: state.tabUrl,
  });

  if (res?.ok) {
    state.settings = res.settings;
    if (res.tabState) state.tabState = res.tabState;
    applyTheme(state.settings.theme);
    renderAll();
    announce('Preferencias guardadas');
  }
}

function renderAll() {
  renderGlobalStrip();
  renderCurrentTab();
  renderRecentChecks();
  renderSpainAndSettings();
}

// --- BOOTSTRAP ---

document.addEventListener('DOMContentLoaded', async () => {
  initTabs();

  els.btnRefresh.addEventListener('click', () => handleRefresh({ force: true }));
  els.btnForceSync.addEventListener('click', () => handleRefresh({ force: true }));
  els.btnResolveDns.addEventListener('click', handleResolveTabDns);

  els.manualForm.addEventListener('submit', (e) => {
    e.preventDefault();
    runManualCheck(els.manualInput.value);
  });

  els.settingIsp.addEventListener('change', (e) => {
    handleSettingsChange({ userIsp: e.target.value });
  });

  els.settingTheme.addEventListener('change', (e) => {
    handleSettingsChange({ theme: e.target.value });
  });

  els.settingNotifySite.addEventListener('change', (e) => {
    handleSettingsChange({ notifyOnBlockedSite: e.target.checked });
  });

  els.settingNotifyWave.addEventListener('change', (e) => {
    handleSettingsChange({ notifyOnGlobalWave: e.target.checked });
  });

  try {
    const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
    state.tabId = tab?.id ?? null;
    state.tabUrl = tab?.url ?? null;

    const response = await ext.runtime.sendMessage({
      type: 'GET_POPUP_DATA',
      tabId: state.tabId,
      tabUrl: state.tabUrl,
    });

    if (response?.ok) {
      state.tabState = response.tabState;
      state.globalStats = response.globalStats;
      state.meta = response.meta;
      state.settings = { ...DEFAULT_SETTINGS, ...(response.settings || {}) };
      state.recentChecks = response.recentChecks || [];
      applyTheme(state.settings.theme);
      renderAll();
    }
  } catch (err) {
    console.error('Error inicializando popup:', err);
    els.currentStatusTitle.textContent = 'Error cargando estado';
    els.currentStatusSubtitle.textContent = 'Vuelve a abrir el popup o recarga la extensión.';
  }
});
