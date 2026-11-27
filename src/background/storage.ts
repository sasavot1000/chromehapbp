/**
 * chrome.storage wrapper.
 *
 * Layout — chosen so that secrets are never mixed with renderable data:
 *
 *   chrome.storage.local   settings        preferences only
 *   chrome.storage.local   servers         public endpoints (no passwords)
 *   chrome.storage.local   connection      last verified state
 *   chrome.storage.local   importMeta      import metadata (no URL)
 *   chrome.storage.local   proxyAuth       {serverId: {user,pass}}  — only
 *                                          when "remember" is ON
 *   chrome.storage.session proxyAuth       same map, RAM only, when OFF
 *
 * The popup never receives `proxyAuth`: AppState contains public servers only.
 */

import type { ConnectionState, ProxyAuth, Settings, StoredServer } from '../shared/types.ts';
import { normalizeServer, normalizeSettings } from '../core/settings.ts';

const SETTINGS_KEY = 'settings';
const SERVERS_KEY = 'servers';
const CONNECTION_KEY = 'connection';
const AUTH_KEY = 'proxyAuth';

type AuthMap = Record<string, ProxyAuth>;

export const EMPTY_CONNECTION: ConnectionState = {
  phase: 'disconnected',
  serverId: null,
  steps: [],
  levelOfControl: null,
  connectedAt: null,
  publicIp: null,
  error: null,
};

/* ------------------------------- settings ------------------------------ */

export const loadSettings = async (): Promise<Settings> => {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return normalizeSettings(stored[SETTINGS_KEY]);
};

export const saveSettings = async (settings: Settings): Promise<void> => {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
};

/* -------------------------------- servers ------------------------------ */

const readAuthMap = async (remember: boolean): Promise<AuthMap> => {
  try {
    const store = remember ? chrome.storage.local : chrome.storage.session;
    const stored = await store.get(AUTH_KEY);
    const raw = stored[AUTH_KEY];
    if (!raw || typeof raw !== 'object') return {};
    const out: AuthMap = {};
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const auth = value as Partial<ProxyAuth>;
      if (typeof auth.user === 'string' && typeof auth.pass === 'string' && auth.user.length <= 256) {
        out[id.slice(0, 64)] = { user: auth.user, pass: auth.pass };
      }
    }
    return out;
  } catch {
    return {};
  }
};

const writeAuthMap = async (map: AuthMap, remember: boolean): Promise<void> => {
  const primary = remember ? chrome.storage.local : chrome.storage.session;
  const secondary = remember ? chrome.storage.session : chrome.storage.local;
  await primary.set({ [AUTH_KEY]: map });
  // Do not leave credentials in the other store after switching the setting.
  await secondary.remove(AUTH_KEY).catch(() => undefined);
};

export const loadServers = async (settings: Settings): Promise<StoredServer[]> => {
  const stored = await chrome.storage.local.get(SERVERS_KEY);
  const raw = stored[SERVERS_KEY];
  if (!Array.isArray(raw)) return [];
  const authMap = await readAuthMap(settings.rememberProxyAuth);
  return raw
    .slice(0, 5000)
    .map((entry) => {
      const server = normalizeServer(entry, false);
      if (!server) return null;
      const auth = authMap[server.id] ?? null;
      return { ...server, auth, unsupportedAuth: server.scheme.startsWith('socks') && auth !== null };
    })
    .filter((entry): entry is StoredServer => entry !== null);
};

export const saveServers = async (servers: StoredServer[], remember: boolean): Promise<void> => {
  const publicServers = servers.map((server) => ({ ...server, auth: null }));
  const authMap: AuthMap = {};
  for (const server of servers) {
    if (server.auth) authMap[server.id] = server.auth;
  }
  await chrome.storage.local.set({ [SERVERS_KEY]: publicServers });
  await writeAuthMap(authMap, remember && Object.keys(authMap).length > 0);
};

/** Only the credentials of one server — used when the user re-imports. */
export const readStoredAuth = async (settings: Settings): Promise<AuthMap> =>
  readAuthMap(settings.rememberProxyAuth);

export const saveSingleAuth = async (
  serverId: string,
  auth: ProxyAuth | null,
  remember: boolean,
): Promise<void> => {
  const map = await readAuthMap(remember);
  if (auth) map[serverId] = auth;
  else delete map[serverId];
  await writeAuthMap(map, remember);
};

/* ------------------------------- connection ---------------------------- */

export const loadConnection = async (): Promise<ConnectionState> => {
  const stored = await chrome.storage.local.get(CONNECTION_KEY);
  const value = stored[CONNECTION_KEY] as Partial<ConnectionState> | undefined;
  if (!value || typeof value !== 'object') return { ...EMPTY_CONNECTION };

  const phase = value.phase;
  return {
    phase:
      phase === 'connecting' || phase === 'connected' || phase === 'error' || phase === 'disconnected'
        ? phase
        : 'disconnected',
    serverId: typeof value.serverId === 'string' ? value.serverId.slice(0, 64) : null,
    steps: Array.isArray(value.steps) ? value.steps.slice(0, 10) : [],
    levelOfControl: typeof value.levelOfControl === 'string' ? value.levelOfControl : null,
    connectedAt: typeof value.connectedAt === 'number' ? value.connectedAt : null,
    publicIp: typeof value.publicIp === 'string' ? value.publicIp.slice(0, 64) : null,
    error:
      value.error && typeof value.error === 'object' && typeof value.error.code === 'string'
        ? { code: value.error.code, message: String(value.error.message ?? '').slice(0, 300) }
        : null,
  };
};

export const saveConnection = async (state: ConnectionState): Promise<void> => {
  await chrome.storage.local.set({ [CONNECTION_KEY]: state });
};

/* -------------------------------- cleanup ------------------------------ */

export const clearAll = async (): Promise<void> => {
  await chrome.storage.local.remove([SETTINGS_KEY, SERVERS_KEY, AUTH_KEY, 'importMeta']);
  await chrome.storage.session.remove(AUTH_KEY).catch(() => undefined);
};
