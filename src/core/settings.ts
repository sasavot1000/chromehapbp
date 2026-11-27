/**
 * Settings defaults, migration and validation.
 *
 * Everything is re-validated on read: chrome.storage.local can be edited by
 * another extension page or in DevTools, so the service worker never trusts
 * what it finds there.
 */

import type { ProxyAuth, Settings, StoredServer, SubscriptionFilter } from '../shared/types.ts';
import { asString, clamp, isObject } from '../shared/util.ts';

export const DEFAULT_BYPASS_LIST: string[] = ['localhost', '127.0.0.1', '[::1]', '<local>'];

export const DEFAULT_SETTINGS: Settings = {
  schemaVersion: 1,
  subscriptionList: [],
  selectedServerId: null,
  desiredConnected: false,
  bypassList: DEFAULT_BYPASS_LIST,
  connectTimeoutMs: 12_000,
  probeTimeoutMs: 6_000,
  allowPrivateNetworkAccess: false,
  externalProbe: true,
  rememberProxyAuth: true,
  theme: 'dark',
};

const isScheme = (value: unknown): value is StoredServer['scheme'] =>
  value === 'http' || value === 'https' || value === 'socks4' || value === 'socks5' || value === 'quic';

const isSource = (value: unknown): value is StoredServer['source'] =>
  value === 'http' ||
  value === 'https' ||
  value === 'socks5' ||
  value === 'socks4' ||
  value === 'hy2' ||
  value === 'tuic';

const normalizeAuth = (raw: unknown): ProxyAuth | null => {
  if (!isObject(raw)) return null;
  const user = asString(raw['user']);
  const pass = asString(raw['pass']);
  if (!user || pass === null) return null;
  if (user.length > 256 || pass.length > 256) return null;
  if (/[\r\n]/.test(user) || /[\r\n]/.test(pass)) return null;
  return { user, pass };
};

/** Accepts anything, returns a StoredServer or null. */
export const normalizeServer = (raw: unknown, keepAuth: boolean): StoredServer | null => {
  if (!isObject(raw)) return null;
  const id = asString(raw['id']);
  const host = asString(raw['host']);
  const name = asString(raw['name']);
  const port = raw['port'];
  if (!id || !host || !name) return null;
  if (typeof port !== 'number' || !Number.isInteger(port) || port <= 0 || port > 65535) return null;
  if (!/^[a-zA-Z0-9._:-]+$/.test(host)) return null;
  if (!isScheme(raw['scheme']) || !isSource(raw['source'])) return null;

  const group = asString(raw['group']);
  const note = asString(raw['note']);
  const auth = keepAuth ? normalizeAuth(raw['auth']) : null;

  return {
    id: id.slice(0, 64),
    name: name.slice(0, 120),
    group: group ? group.slice(0, 40) : null,
    scheme: raw['scheme'],
    host: host.toLowerCase(),
    port,
    source: raw['source'],
    hasInlineAuth: raw['hasInlineAuth'] === true,
    unsupportedAuth: raw['unsupportedAuth'] === true || (auth !== null && raw['scheme'] === 'socks5'),
    auth,
    ...(note ? { note: note.slice(0, 80) } : {}),
  };
};

const normalizeFilters = (raw: unknown): SubscriptionFilter[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 20)
    .filter(isObject)
    .map((f) => {
      const origin = asString(f['origin']);
      return {
        include: String(f['include'] ?? '').slice(0, 500),
        exclude: String(f['exclude'] ?? '').slice(0, 500),
        ...(origin && /^https?:\/\/[a-zA-Z0-9.-]+\/\*$/.test(origin) ? { origin } : {}),
      };
    });
};

export const normalizeSettings = (raw: unknown): Settings => {
  if (!isObject(raw)) return { ...DEFAULT_SETTINGS };

  const bypassRaw = Array.isArray(raw['bypassList']) ? raw['bypassList'] : DEFAULT_BYPASS_LIST;
  const bypassList = bypassRaw
    .slice(0, 50)
    .map((v) => String(v).slice(0, 200))
    .filter((v) => v.length > 0 && !/[\r\n]/.test(v));

  return {
    schemaVersion: 1,
    subscriptionList: normalizeFilters(raw['subscriptionList']),
    selectedServerId: asString(raw['selectedServerId'])?.slice(0, 64) ?? null,
    desiredConnected: raw['desiredConnected'] === true,
    bypassList: bypassList.length ? bypassList : [...DEFAULT_BYPASS_LIST],
    connectTimeoutMs: clamp(Number(raw['connectTimeoutMs']) || 12_000, 4_000, 45_000),
    probeTimeoutMs: clamp(Number(raw['probeTimeoutMs']) || 6_000, 2_000, 20_000),
    allowPrivateNetworkAccess: raw['allowPrivateNetworkAccess'] === true,
    externalProbe: raw['externalProbe'] !== false,
    rememberProxyAuth: raw['rememberProxyAuth'] !== false,
    theme: 'dark',
  };
};

/** Drop credentials before anything leaves the service worker. */
export const toPublicServer = (server: StoredServer): StoredServer => ({
  ...server,
  auth: null,
});
