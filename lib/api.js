import { DEFAULT_SETTINGS, STORAGE_KEYS } from './constants.js';

export const ext = globalThis.browser ?? globalThis.chrome;

export async function getLocal(keys) {
  return ext.storage.local.get(keys);
}

export async function setLocal(items) {
  return ext.storage.local.set(items);
}

export async function removeLocal(keys) {
  return ext.storage.local.remove(keys);
}

export async function getSession(keys) {
  if (ext.storage.session) {
    return ext.storage.session.get(keys);
  }
  return ext.storage.local.get(keys);
}

export async function setSession(items) {
  if (ext.storage.session) {
    return ext.storage.session.set(items);
  }
  return ext.storage.local.set(items);
}

export async function removeSession(keys) {
  if (ext.storage.session) {
    return ext.storage.session.remove(keys);
  }
  return ext.storage.local.remove(keys);
}

export async function getSettings() {
  try {
    if (ext.storage.sync) {
      const data = await ext.storage.sync.get(STORAGE_KEYS.SETTINGS);
      if (data && data[STORAGE_KEYS.SETTINGS]) {
        return { ...DEFAULT_SETTINGS, ...data[STORAGE_KEYS.SETTINGS] };
      }
    }
  } catch {
    // Fallback to local storage if sync is unavailable or disabled
  }

  try {
    const localData = await ext.storage.local.get(STORAGE_KEYS.SETTINGS);
    if (localData && localData[STORAGE_KEYS.SETTINGS]) {
      return { ...DEFAULT_SETTINGS, ...localData[STORAGE_KEYS.SETTINGS] };
    }
  } catch {
    // Ignore and return defaults
  }

  return { ...DEFAULT_SETTINGS };
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const next = { ...current, ...partial };

  try {
    if (ext.storage.sync) {
      await ext.storage.sync.set({ [STORAGE_KEYS.SETTINGS]: next });
    }
  } catch {
    // Sync may fail on restricted profiles; persist locally too
  }

  await ext.storage.local.set({ [STORAGE_KEYS.SETTINGS]: next });
  return next;
}

export async function setTabActionUI(tabId, { iconPaths, badgeText = '', badgeColor = null, title = '' }) {
  if (typeof tabId !== 'number' || tabId < 0) return;

  try {
    if (iconPaths) {
      await ext.action.setIcon({ tabId, path: iconPaths });
    }
  } catch {
    // Tab may have been closed before update completed
  }

  try {
    await ext.action.setBadgeText({ tabId, text: badgeText });
    if (badgeText && badgeColor) {
      await ext.action.setBadgeBackgroundColor({ tabId, color: badgeColor });
      if (typeof ext.action.setBadgeTextColor === 'function') {
        await ext.action.setBadgeTextColor({ tabId, color: '#ffffff' });
      }
    }
  } catch {
    // Ignore closed tab errors
  }

  try {
    if (title) {
      await ext.action.setTitle({ tabId, title });
    }
  } catch {
    // Ignore closed tab errors
  }
}

export async function createDesktopNotification(id, { title, message, iconPath }) {
  if (!ext.notifications?.create) return;
  try {
    const iconUrl = ext.runtime.getURL(iconPath || 'icons/cf-blocked-128.png');
    await ext.notifications.create(id, {
      type: 'basic',
      iconUrl,
      title,
      message,
      priority: 1,
    });
  } catch (err) {
    console.warn('No se pudo mostrar notificación:', err?.message || err);
  }
}
