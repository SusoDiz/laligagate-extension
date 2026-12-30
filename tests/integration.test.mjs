import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildCompactIndex, evaluateIPs } from '../lib/blocklist.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  // PNG signature + IHDR chunk width (offset 16) and height (offset 20)
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `Not a valid PNG: ${filePath}`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('Chrome and Firefox manifests are valid MV3, synced in version, and reference real sized icons', () => {
  const chrome = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const firefox = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.firefox.json'), 'utf8'));

  assert.equal(chrome.manifest_version, 3);
  assert.equal(firefox.manifest_version, 3);
  assert.equal(chrome.version, firefox.version);
  assert.ok(chrome.name.length <= 75);
  assert.ok(chrome.description.length <= 132);

  // Chrome uses service_worker, Firefox uses scripts + gecko settings
  assert.equal(chrome.background.service_worker, 'background.js');
  assert.equal(chrome.background.scripts, undefined);
  assert.deepEqual(firefox.background.scripts, ['background.js']);
  assert.ok(firefox.browser_specific_settings?.gecko?.id);
  assert.ok(firefox.browser_specific_settings?.gecko?.data_collection_permissions?.required);
  assert.ok(firefox.browser_specific_settings?.gecko_android?.strict_min_version);

  // Verify every declared icon size matches actual PNG dimensions
  for (const manifest of [chrome, firefox]) {
    for (const [sizeStr, relPath] of Object.entries(manifest.icons)) {
      const fullPath = path.join(ROOT, relPath);
      assert.ok(fs.existsSync(fullPath), `Missing icon: ${relPath}`);
      const { width, height } = readPngDimensions(fullPath);
      const expected = Number(sizeStr);
      assert.equal(width, expected, `${relPath} width mismatch`);
      assert.equal(height, expected, `${relPath} height mismatch`);
    }
    for (const [sizeStr, relPath] of Object.entries(manifest.action.default_icon)) {
      const fullPath = path.join(ROOT, relPath);
      assert.ok(fs.existsSync(fullPath), `Missing action icon: ${relPath}`);
      const { width, height } = readPngDimensions(fullPath);
      const expected = Number(sizeStr);
      assert.equal(width, expected, `${relPath} width mismatch`);
      assert.equal(height, expected, `${relPath} height mismatch`);
    }
  }

  // Verify all 4 state icon sets exist in 16, 48, 128
  for (const state of ['cf-off', 'cf-on', 'cf-warning', 'cf-blocked']) {
    for (const size of [16, 48, 128]) {
      const rel = `icons/${state}-${size}.png`;
      const full = path.join(ROOT, rel);
      assert.ok(fs.existsSync(full), `Missing ${rel}`);
      const dims = readPngDimensions(full);
      assert.deepEqual(dims, { width: size, height: size });
    }
  }
});

test('MV3 CSP, XSS safety, and async/await hygiene checks', () => {
  const html = fs.readFileSync(path.join(ROOT, 'popup.html'), 'utf8');
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), 'No inline <script> allowed in popup.html');
  assert.ok(!/\son[a-z]+\s*=/i.test(html), 'No inline event handlers allowed in popup.html');
  assert.ok(html.includes('<meta name="color-scheme" content="light dark">'));

  const css = fs.readFileSync(path.join(ROOT, 'popup.css'), 'utf8');
  assert.ok(css.includes('@media (pointer: coarse)'), 'Mobile touch layout media query expected');
  assert.ok(css.includes('max-width: 100%'), 'Responsive width expected for mobile popups');

  const jsFiles = [
    'background.js',
    'popup.js',
    'lib/api.js',
    'lib/blocklist.js',
    'lib/constants.js',
    'lib/doh.js',
    'lib/ip-utils.js',
  ];

  for (const rel of jsFiles) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!/\.innerHTML\b|\.outerHTML\b/.test(code), `innerHTML/outerHTML must not be used in ${rel}`);
    assert.ok(!/\beval\s*\(/.test(code), `eval must not be used in ${rel}`);
    assert.ok(!/\.then\s*\(/.test(code), `Prefer async/await over .then() in ${rel}`);
  }
});

test('Background service worker loads cleanly and handles messages with mocked WebExtension API', async () => {
  const localStore = new Map();
  const sessionStore = new Map();
  const syncStore = new Map();
  let messageListener = null;
  const actionUpdates = [];

  const makeStorageArea = (map) => ({
    async get(keys) {
      if (typeof keys === 'string') {
        return map.has(keys) ? { [keys]: map.get(keys) } : {};
      }
      if (Array.isArray(keys)) {
        const out = {};
        for (const k of keys) if (map.has(k)) out[k] = map.get(k);
        return out;
      }
      return Object.fromEntries(map.entries());
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) map.set(k, v);
    },
    async remove(keys) {
      for (const k of Array.isArray(keys) ? keys : [keys]) map.delete(k);
    },
  });

  // Pre-seed compact index so test needs no network
  const seededIndex = buildCompactIndex({
    lastUpdate: '2026-12-30 13:07:39Z',
    data: [
      {
        ip: '104.16.93.114',
        isp: 'Movistar',
        description: 'Cloudflare',
        stateChanges: [{ timestamp: '2026-12-30 12:00:00Z', state: true }],
      },
    ],
  });
  localStore.set('blocklist_index_v2', seededIndex);

  globalThis.chrome = {
    runtime: {
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
      onMessage: {
        addListener(fn) {
          messageListener = fn;
        },
      },
      getURL: (p) => `chrome-extension://test/${p}`,
    },
    alarms: {
      onAlarm: { addListener() {} },
      async get() {
        return { name: 'refreshBlockList', periodInMinutes: 5 };
      },
      async create() {},
    },
    webRequest: {
      onBeforeRequest: { addListener() {} },
      onHeadersReceived: { addListener() {} },
      onErrorOccurred: { addListener() {} },
    },
    tabs: {
      onCreated: { addListener() {} },
      onUpdated: { addListener() {} },
      onRemoved: { addListener() {} },
      async query() {
        return [];
      },
      async create() {},
    },
    action: {
      async setIcon(arg) {
        actionUpdates.push(['icon', arg]);
      },
      async setBadgeText(arg) {
        actionUpdates.push(['badge', arg]);
      },
      async setBadgeBackgroundColor(arg) {
        actionUpdates.push(['color', arg]);
      },
      async setBadgeTextColor(arg) {
        actionUpdates.push(['textColor', arg]);
      },
      async setTitle(arg) {
        actionUpdates.push(['title', arg]);
      },
    },
    notifications: {
      onClicked: { addListener() {} },
      async create() {},
    },
    storage: {
      local: makeStorageArea(localStore),
      session: makeStorageArea(sessionStore),
      sync: makeStorageArea(syncStore),
    },
  };

  await import('../background.js');
  assert.ok(typeof messageListener === 'function', 'onMessage listener registered');

  const sendMessage = (msg) =>
    new Promise((resolve) => {
      const keepOpen = messageListener(msg, {}, resolve);
      assert.equal(keepOpen, true, 'Async listener must return true');
    });

  // Check manual IP query via background handler
  const manualRes = await sendMessage({ type: 'CHECK_MANUAL_TARGET', query: '104.16.93.114' });
  assert.equal(manualRes.ok, true);
  assert.equal(manualRes.blockStatus.status, 'blocked');
  assert.equal(manualRes.blockStatus.blockingIspCount, 1);
  assert.equal(manualRes.isCloudflare, true);

  // Update settings to DIGI and re-check same IP -> should report blocked_other_isp
  const settingsRes = await sendMessage({
    type: 'UPDATE_SETTINGS',
    settings: { userIsp: 'DIGI', theme: 'dark' },
  });
  assert.equal(settingsRes.ok, true);
  assert.equal(settingsRes.settings.userIsp, 'DIGI');
  assert.equal(settingsRes.settings.theme, 'dark');

  const manualResDigi = await sendMessage({ type: 'CHECK_MANUAL_TARGET', query: '104.16.93.114' });
  assert.equal(manualResDigi.blockStatus.status, 'blocked_other_isp');
  assert.equal(manualResDigi.blockStatus.userIspStatus, 'clean');

  // Verify non-HTTP tab handled gracefully
  const popupData = await sendMessage({
    type: 'GET_POPUP_DATA',
    tabId: 42,
    tabUrl: 'chrome://extensions/',
  });
  assert.equal(popupData.ok, true);
  assert.equal(popupData.tabState.isWebPage, false);
  assert.ok(actionUpdates.length > 0);

  delete globalThis.chrome;
});

test('Live hayahora.futbol data.json compacts well under MV3 storage quota (optional network)', async (t) => {
  let response;
  try {
    response = await fetch('https://hayahora.futbol/estado/data.json');
  } catch {
    t.skip('Sin conexión de red disponible para prueba contra API en vivo');
    return;
  }

  assert.equal(response.ok, true);
  const rawText = await response.text();
  const rawData = JSON.parse(rawText);
  const compact = buildCompactIndex(rawData, { etag: response.headers.get('etag') });
  const compactBytes = Buffer.byteLength(JSON.stringify(compact), 'utf8');

  assert.ok(compact.globalStats.totalMonitoredIPs > 100, 'Should index monitored IPs');
  assert.ok(
    compactBytes < 2 * 1024 * 1024,
    `Compact index should be well under 2 MB (got ${(compactBytes / 1024).toFixed(0)} KB from ${(rawText.length / 1024).toFixed(0)} KB raw)`,
  );

  // Evaluate a real IP from the live feed
  const sampleIp = Object.keys(compact.ips)[0];
  const evaluation = evaluateIPs(compact, [sampleIp]);
  assert.ok(['blocked', 'historical', 'monitored_clean'].includes(evaluation.status));
});
