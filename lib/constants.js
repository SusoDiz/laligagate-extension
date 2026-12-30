export const BLOCKLIST_URL = 'https://hayahora.futbol/estado/data.json';
export const HAYAHORA_SITE_URL = 'https://hayahora.futbol/';

export const REFRESH_ALARM_NAME = 'refreshBlockList';
export const REFRESH_INTERVAL_MINUTES = 5;

export const NOTIFICATION_COOLDOWN_MS = 15 * 60 * 1000; // 15 min per domain/state
export const MAX_RECENT_MANUAL_CHECKS = 6;

export const STORAGE_KEYS = {
  BLOCKLIST_INDEX: 'blocklist_index_v2',
  SETTINGS: 'user_settings_v2',
  LAST_WAVE_SNAPSHOT: 'last_wave_snapshot_v2',
  RECENT_CHECKS: 'recent_manual_checks_v2',
  TAB_PREFIX: 'tab_state_',
  NOTIF_PREFIX: 'notif_ts_',
};

export const DEFAULT_SETTINGS = Object.freeze({
  userIsp: '',
  notifyOnBlockedSite: true,
  notifyOnGlobalWave: true,
  theme: 'auto', // 'auto' | 'light' | 'dark'
});

export const PREFERRED_ISP_ORDER = [
  'Movistar',
  'DIGI',
  'Orange',
  'Vodafone',
  'Masmovil',
];

export const ISP_DISPLAY_NAMES = Object.freeze({
  Movistar: 'Movistar',
  DIGI: 'DIGI',
  Orange: 'Orange',
  Vodafone: 'Vodafone',
  Masmovil: 'MásMóvil',
});

export function formatIspName(isp) {
  if (!isp) return '';
  return ISP_DISPLAY_NAMES[isp] || isp;
}

export const ICON_PATHS = Object.freeze({
  off: {
    16: 'icons/cf-off-16.png',
    48: 'icons/cf-off-48.png',
    128: 'icons/cf-off-128.png',
  },
  on: {
    16: 'icons/cf-on-16.png',
    48: 'icons/cf-on-48.png',
    128: 'icons/cf-on-128.png',
  },
  warning: {
    16: 'icons/cf-warning-16.png',
    48: 'icons/cf-warning-48.png',
    128: 'icons/cf-warning-128.png',
  },
  blocked: {
    16: 'icons/cf-blocked-16.png',
    48: 'icons/cf-blocked-48.png',
    128: 'icons/cf-blocked-128.png',
  },
});

export const BADGE_COLORS = Object.freeze({
  blocked: '#dc2626',
  otherIsp: '#d97706',
  text: '#ffffff',
});

export const IGNORED_WEBREQUEST_ERRORS = new Set([
  'net::ERR_ABORTED',
  'NS_BINDING_ABORTED',
  'net::ERR_CACHE_MISS',
  'net::ERR_BLOCKED_BY_CLIENT',
  'net::ERR_BLOCKED_BY_RESPONSE',
]);

export const BLOCK_SUSPECT_ERRORS = new Set([
  'net::ERR_CONNECTION_RESET',
  'net::ERR_CONNECTION_TIMED_OUT',
  'net::ERR_CONNECTION_REFUSED',
  'net::ERR_CONNECTION_CLOSED',
  'net::ERR_TIMED_OUT',
  'net::ERR_EMPTY_RESPONSE',
  'net::ERR_SSL_PROTOCOL_ERROR',
  'net::ERR_SSL_VERSION_OR_CIPHER_MISMATCH',
  'net::ERR_TUNNEL_CONNECTION_FAILED',
  'net::ERR_ADDRESS_UNREACHABLE',
  'net::ERR_NETWORK_ACCESS_DENIED',
  'net::ERR_HTTP2_PROTOCOL_ERROR',
  'net::ERR_QUIC_PROTOCOL_ERROR',
  'NS_ERROR_NET_RESET',
  'NS_ERROR_NET_TIMEOUT',
  'NS_ERROR_CONNECTION_REFUSED',
  'NS_ERROR_NET_INTERRUPT',
  'SSL_ERROR_RX_RECORD_TOO_LONG',
]);
