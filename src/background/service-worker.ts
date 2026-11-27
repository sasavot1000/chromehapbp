/**
 * Service worker — the single writer of proxy state.
 *
 * The popup never calls chrome.proxy.*; it sends messages and renders what the
 * worker reports. That keeps the "is it really connected?" answer in exactly
 * one place, which is what makes the status honest.
 */

import type {
  AppState,
  BgRequest,
  BgResponse,
  CheckStep,
  ConnectionState,
  ErrorCode,
  ImportMeta,
  ImportResult,
  PermissionInfo,
  ProxyServer,
  Settings,
  StoredServer,
} from '../shared/types.ts';
import { toPublicServer } from '../core/settings.ts';
import { analyzeInput, toOriginPattern } from '../core/link.ts';
import { connect, hasProxyApi, matchesEndpoint, readDirectIp, readEffective, restoreSystem } from './connection.ts';
import { answerAuthChallenge, setActiveCredentials } from './credentials.ts';
import { importFromText, importFromUrl } from './import.ts';
import {
  clearAll,
  EMPTY_CONNECTION,
  loadConnection,
  loadServers,
  loadSettings,
  readStoredAuth,
  saveConnection,
  saveServers,
  saveSettings,
} from './storage.ts';
import { clearNotices, pushNotice, readNotices } from './notices.ts';
import { probeFetch, PROBE_URL } from './probe.ts';

const KEEPALIVE_ALARM = 'veil-keepalive';
const META_KEY = 'importMeta';

/* ------------------------------- badge -------------------------------- */

const setBadge = async (connection: ConnectionState): Promise<void> => {
  const styles: Record<ConnectionState['phase'], { text: string; color: string }> = {
    connected: { text: 'ON', color: '#2fd27f' },
    connecting: { text: '…', color: '#f2b544' },
    error: { text: '!', color: '#ff5d6c' },
    disconnected: { text: '', color: '#4a5568' },
  };
  const style = styles[connection.phase];
  try {
    await chrome.action.setBadgeText({ text: style.text });
    await chrome.action.setBadgeBackgroundColor({ color: style.color });
    await chrome.action.setTitle({
      title: connection.phase === 'connected' ? 'Veil — подключено' : 'Veil — Browser Proxy',
    });
  } catch {
    // Badge is cosmetic; never fail a flow because of it.
  }
};

/* ------------------------------- helpers ------------------------------ */

const loadAll = async (): Promise<{ settings: Settings; servers: StoredServer[] }> => {
  const settings = await loadSettings();
  const servers = await loadServers(settings);
  return { settings, servers };
};

const pickServer = (settings: Settings, servers: StoredServer[]): StoredServer | null =>
  servers.find((server) => server.id === settings.selectedServerId) ?? servers[0] ?? null;

const loadImportMeta = async (): Promise<ImportMeta | null> => {
  const stored = await chrome.storage.local.get(META_KEY);
  const raw = stored[META_KEY];
  return raw && typeof raw === 'object' && typeof (raw as ImportMeta).importedAt === 'number'
    ? (raw as ImportMeta)
    : null;
};

/** Which subscription origins are currently granted (per-origin, not <all_urls>). */
const readPermissionInfo = async (settings: Settings): Promise<PermissionInfo> => {
  const origins = [
    ...new Set(
      settings.subscriptionList
        .map((filter) => filter.origin)
        .filter((origin): origin is string => typeof origin === 'string' && origin.length > 0),
    ),
  ];
  if (origins.length === 0) return { allGranted: true, granted: 0, total: 0 };

  const checks = await Promise.all(
    origins.map((origin) =>
      chrome.permissions.contains({ origins: [origin] }).catch(() => false),
    ),
  );
  const granted = checks.filter(Boolean).length;
  return { allGranted: granted === origins.length, granted, total: origins.length };
};

const buildState = async (): Promise<AppState> => {
  const { settings, servers } = await loadAll();
  const [connection, notices, importMeta, permissions] = await Promise.all([
    loadConnection(),
    readNotices(),
    loadImportMeta(),
    readPermissionInfo(settings),
  ]);

  return {
    settings,
    servers: servers.map(toPublicServer) as ProxyServer[],
    importMeta,
    connection,
    notices,
    permissions,
    env: {
      version: chrome.runtime.getManifest().version,
      hasProxyApi: hasProxyApi(),
      authSupported: typeof chrome.webRequest?.onAuthRequired?.addListener === 'function',
    },
  };
};

const persistConnection = async (connection: ConnectionState): Promise<ConnectionState> => {
  await saveConnection(connection);
  await setBadge(connection);
  return connection;
};

/**
 * Keep the MV3 worker warm while the proxy is up.
 *
 * Why an alarm at all: Chrome terminates idle service workers after ~30 s.
 * A proxy *setting* itself survives (and is re-verified on the next wake-up),
 * but the auth listener only answers challenges while the worker is alive.
 * A 30 s alarm (the minimum Chrome allows) is the smallest keep-alive that
 * Chrome sanctions for this; it only runs while a proxy is actually connected.
 */
const syncAlarms = async (settings: Settings, connection: ConnectionState): Promise<void> => {
  try {
    if (settings.desiredConnected && connection.phase === 'connected') {
      await chrome.alarms.create(KEEPALIVE_ALARM, { periodInMinutes: 0.5 });
    } else {
      await chrome.alarms.clear(KEEPALIVE_ALARM);
    }
  } catch {
    // Not fatal: the alarm only keeps the worker warm.
  }
};

const failure = (
  current: ConnectionState,
  code: ErrorCode,
  message: string,
  steps: CheckStep[] = [],
): ConnectionState => ({
  ...current,
  phase: 'error',
  error: { code, message },
  steps,
  connectedAt: null,
  publicIp: null,
});

/* ------------------------------ connection ----------------------------- */

let connectInFlight: Promise<void> | null = null;

const runConnect = async (reason: 'user' | 'restore'): Promise<void> => {
  const { settings, servers } = await loadAll();
  const server = pickServer(settings, servers);
  const current = await loadConnection();

  if (!server) {
    await persistConnection(failure(current, 'no_server', 'Нет выбранного сервера. Импортируйте подписку.'));
    await pushNotice({ kind: 'error', title: 'Нет сервера', text: 'Импортируйте подписку и выберите сервер.' });
    return;
  }
  if (server.unsupportedAuth) {
    await persistConnection(
      failure(current, 'unsupported_auth', 'Chrome не поддерживает авторизацию для SOCKS-прокси.', []),
    );
    await pushNotice({
      kind: 'error',
      title: 'Нужна авторизация SOCKS',
      text: 'Chrome не передаёт логин/пароль для SOCKS. Выберите HTTP/HTTPS-прокси из этой подписки.',
    });
    return;
  }

  await persistConnection({
    ...current,
    phase: 'connecting',
    serverId: server.id,
    steps: [],
    error: null,
    connectedAt: null,
    publicIp: null,
  });

  // Egress IP *before* the proxy: needed to prove traffic really moved.
  const connectionNow = await loadConnection();
  const keepExistingRoute =
    connectionNow.phase === 'connected' && connectionNow.serverId === server.id;
  const directIp =
    settings.externalProbe && !keepExistingRoute ? await readDirectIp(settings.probeTimeoutMs) : null;

  const result = await connect({ settings, server, directIp });

  if (result.ok) {
    const connected: ConnectionState = {
      phase: 'connected',
      serverId: server.id,
      steps: result.steps,
      levelOfControl: result.levelOfControl,
      connectedAt: Date.now(),
      publicIp: result.publicIp,
      error: null,
    };
    await saveSettings({ ...settings, desiredConnected: true });
    await persistConnection(connected);
    await syncAlarms({ ...settings, desiredConnected: true }, connected);
    await clearNotices();
    if (result.steps.some((s) => s.name === 'external' && !s.ok)) {
      await pushNotice({
        kind: 'info',
        title: 'Прокси работает',
        text: 'Сервис внешнего IP недоступен, поэтому публичный IP не показан. Маршрут проверен через прокси.',
      });
    }
    return;
  }

  const failed = failure(current, result.error?.code ?? 'unknown', result.error?.message ?? 'Прокси не прошёл проверку.', result.steps);
  failed.serverId = server.id;
  await saveSettings({ ...settings, desiredConnected: false });
  await persistConnection(failed);
  await syncAlarms({ ...settings, desiredConnected: false }, failed);
  await pushNotice({
    kind: 'error',
    title: reason === 'restore' ? 'Не удалось восстановить подключение' : 'Подключение не установлено',
    text: failed.error?.message ?? 'Прокси не прошёл проверку.',
  });
};

const connectFlow = (reason: 'user' | 'restore'): Promise<void> => {
  if (connectInFlight) return connectInFlight;
  connectInFlight = runConnect(reason)
    .catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message.slice(0, 200) : 'Неизвестная ошибка';
      await restoreSystem().catch(() => undefined);
      const current = await loadConnection();
      await persistConnection(failure(current, 'unknown', `Сбой подключения: ${message}`));
      await pushNotice({ kind: 'error', title: 'Сбой подключения', text: message });
    })
    .finally(() => {
      connectInFlight = null;
    });
  return connectInFlight;
};

const disconnectFlow = async (): Promise<void> => {
  const { settings } = await loadAll();
  const restored = await restoreSystem();
  setActiveCredentials(null, null);

  const cleared: ConnectionState = { ...EMPTY_CONNECTION };
  await saveSettings({ ...settings, desiredConnected: false });
  await persistConnection(cleared);
  await syncAlarms({ ...settings, desiredConnected: false }, cleared);

  if (!restored) {
    const failed = failure(
      cleared,
      'proxy_unavailable',
      'Не удалось вернуть системные настройки прокси. Проверьте chrome://settings/system.',
    );
    await persistConnection(failed);
    await pushNotice({ kind: 'warn', title: 'Настройки не сброшены', text: failed.error?.message });
  }
};

/**
 * Bring Chrome's proxy in line with the *user's intent*, not with whatever a
 * previous session left behind. Called on startup and after settings changes.
 *
 *  - intent on + server present  -> connect (verified; rolls back on failure)
 *  - intent off                  -> clear, so no stale proxy survives a restart
 */
const reconcile = async (reason: 'startup' | 'settings'): Promise<void> => {
  const { settings, servers } = await loadAll();
  const server = pickServer(settings, servers);

  if (!settings.desiredConnected || !server) {
    if (settings.desiredConnected && !server) {
      await saveSettings({ ...settings, desiredConnected: false });
      await pushNotice({
        kind: 'warn',
        title: 'Сервер не найден',
        text: 'Сохранённый сервер отсутствует. Импортируйте подписку заново.',
      });
    }
    await restoreSystem().catch(() => undefined);
    setActiveCredentials(null, null);
    await persistConnection({ ...EMPTY_CONNECTION });
    return;
  }

  if (server.unsupportedAuth) {
    await saveSettings({ ...settings, desiredConnected: false });
    await restoreSystem().catch(() => undefined);
    await persistConnection(
      failure(
        { ...EMPTY_CONNECTION, serverId: server.id },
        'unsupported_auth',
        'Выбранный сервер требует авторизации SOCKS5, которую Chrome не поддерживает.',
      ),
    );
    return;
  }

  await connectFlow(reason === 'startup' ? 'restore' : 'user');
};

/** Make the in-memory credential cache match storage after a worker wake-up. */
const rehydrate = async (): Promise<void> => {
  const { settings, servers } = await loadAll();
  const server = pickServer(settings, servers);
  const connection = await loadConnection();
  const live = connection.phase === 'connected' || connection.phase === 'connecting';
  setActiveCredentials(live ? (server?.auth ?? null) : null, live ? server : null);
};

/**
 * Guards against a silent lie: if Chrome no longer holds our proxy config
 * (another extension took over, policy change, user reset), the stored
 * "connected" must not survive.
 */
const verifyStillOurs = async (connection: ConnectionState): Promise<boolean> => {
  const { servers } = await loadAll();
  const server = servers.find((s) => s.id === connection.serverId) ?? null;
  if (!server) return false;
  let effective: { value: unknown; levelOfControl: string | null };
  try {
    effective = await readEffective();
  } catch {
    effective = { value: null, levelOfControl: null };
  }
  if (matchesEndpoint(server, effective.value)) return true;

  const failed = failure(
    connection,
    'proxy_not_applied',
    'Настройка прокси в браузере больше не активна (изменена другим расширением или политикой).',
  );
  await persistConnection(failed);
  setActiveCredentials(null, null);
  await restoreSystem().catch(() => undefined);
  await pushNotice({ kind: 'error', title: 'Прокси отключён', text: failed.error?.message });
  return false;
};

/* ------------------------------ messaging ------------------------------ */

chrome.runtime.onMessage.addListener((message: BgRequest, _sender, sendResponse) => {
  void handleMessage(message)
    .then(sendResponse)
    .catch((error: unknown) => {
      sendResponse({
        type: 'error',
        message: error instanceof Error ? error.message.slice(0, 200) : 'Внутренняя ошибка',
      } satisfies BgResponse);
    });
  return true; // keep the channel open for the async response
});

const handleMessage = async (message: BgRequest): Promise<BgResponse> => {
  switch (message.type) {
    case 'get_state':
      return { type: 'state', state: await buildState() };

    case 'import_subscription':
      return { type: 'import', result: await handleImport(message.url) };

    case 'connect': {
      await connectFlow('user');
      return { type: 'state', state: await buildState() };
    }

    case 'disconnect': {
      await disconnectFlow();
      return { type: 'state', state: await buildState() };
    }

    case 'recheck': {
      const connection = await loadConnection();
      if (connection.phase === 'connected' || connection.phase === 'error') {
        await connectFlow('user');
      }
      return { type: 'state', state: await buildState() };
    }

    case 'select_server': {
      const { settings, servers } = await loadAll();
      if (!servers.some((s) => s.id === message.serverId)) {
        return { type: 'state', state: await buildState() };
      }
      await saveSettings({ ...settings, selectedServerId: message.serverId });
      const connection = await loadConnection();

      if (connection.phase === 'connected' || connection.phase === 'connecting') {
        await connectFlow('user');
      } else {
        await persistConnection({ ...EMPTY_CONNECTION, serverId: message.serverId });
        setActiveCredentials(null, null);
      }
      return { type: 'state', state: await buildState() };
    }

    case 'clear_subscription': {
      const connection = await loadConnection();
      if (connection.phase === 'connected' || connection.phase === 'connecting') {
        await disconnectFlow();
      }
      await clearAll();
      const { settings } = await loadAll();
      await saveSettings({ ...settings, subscriptionList: [], selectedServerId: null });
      await chrome.storage.local.remove(META_KEY);
      await clearNotices();
      return { type: 'state', state: await buildState() };
    }

    case 'update_settings': {
      const { settings, servers } = await loadAll();
      const merged = applyPatch(settings, message.patch);
      await saveSettings(merged);

      // Host access revoked in chrome://extensions: stop lying about "connected".
      if (message.patch.subscriptionList !== undefined) {
        const info = await readPermissionInfo(merged);
        if (!info.allGranted) {
          await pushNotice({
            kind: 'warn',
            title: 'Доступ к подписке отозван',
            text: 'Chrome больше не даёт доступ к домену подписки. Проверьте «Доступ к подписке» в диагностике.',
          });
        }
      }

      if (message.patch.rememberProxyAuth !== undefined) {
        // Moving the credential map between local and session storage.
        await saveServers(servers, merged.rememberProxyAuth);
      }
      const live = await loadConnection();
      const server = pickServer(merged, servers);
      if (live.phase === 'connected' || live.phase === 'connecting') {
        setActiveCredentials(server?.auth ?? null, server);
      }

      // Re-apply when the routing target or its bypass list changed while the
      // user expects to be connected (otherwise Chrome keeps the old config).
      const bypassChanged = JSON.stringify(merged.bypassList) !== JSON.stringify(settings.bypassList);
      const targetChanged = merged.selectedServerId !== settings.selectedServerId;
      const intentChanged = merged.desiredConnected !== settings.desiredConnected;
      if (merged.desiredConnected && (bypassChanged || targetChanged || intentChanged)) {
        await reconcile('settings');
      } else if (!merged.desiredConnected && intentChanged) {
        await restoreSystem().catch(() => undefined);
        await persistConnection({ ...EMPTY_CONNECTION });
      }
      return { type: 'state', state: await buildState() };
    }

    case 'dismiss_notices': {
      await clearNotices();
      return { type: 'state', state: await buildState() };
    }

    case 'grant_origins': {
      const granted = await chrome.permissions
        .contains({ origins: message.origins })
        .catch(() => false);
      return { type: 'permission', granted, hosted: granted };
    }

    case 'probe_host': {
      try {
        const pattern = toOriginPattern(message.url);
        if (!pattern) return { type: 'permission', granted: false, hosted: false };
        const granted = await chrome.permissions.contains({ origins: [pattern] });
        return { type: 'permission', granted, hosted: false };
      } catch {
        return { type: 'permission', granted: false, hosted: false };
      }
    }

    default:
      return { type: 'error', message: 'Неизвестная команда' };
  }
};

const handleImport = async (url: string): Promise<ImportResult> => {
  const analysis = analyzeInput(url);
  if (analysis.kind === 'invalid') {
    return failedImport('bad_link', analysis.reason);
  }

  const { settings } = await loadAll();
  const isDirect = analysis.kind === 'server';

  const outcome = isDirect
    ? await importFromText(analysis.url, settings, settings.subscriptionList, {
        origin: 'прямая ссылка',
        tokenHint: '',
        fingerprint: '',
      })
    : await importFromUrl(analysis.url, settings, settings.subscriptionList);

  if (!outcome.result.ok || !outcome.nextSettings) {
    if (outcome.result.error) {
      await pushNotice({ kind: 'error', title: 'Импорт не выполнен', text: outcome.result.error.message });
    }
    return outcome.result;
  }

  // Preserve credentials we already had for identical endpoints.
  const previousAuth = await readStoredAuth(settings);
  const stored: StoredServer[] = outcome.internalServers.map((server) => ({
    ...server,
    auth: server.auth ?? previousAuth[server.id] ?? null,
  }));

  await saveServers(stored, settings.rememberProxyAuth);

  // Remember *which origin* the servers came from so the UI can show whether
  // access is still granted. The full URL is never persisted.
  const originPattern =
    !isDirect && outcome.result.meta
      ? `${outcome.result.meta.origin.replace(/\/+$/, '')}/*`
      : null;
  const existing = settings.subscriptionList.filter((f) => f.origin !== originPattern);
  const subscriptionList = originPattern
    ? [...existing.slice(0, 19), { include: '', exclude: '', origin: originPattern }]
    : existing;

  const nextSettings: Settings = { ...outcome.nextSettings, subscriptionList };
  await saveSettings(nextSettings);
  await chrome.storage.local.set({ [META_KEY]: isDirect ? null : outcome.result.meta });

  if (!isDirect) {
    await pushNotice({
      kind: 'success',
      title: 'Подписка импортирована',
      text: `${outcome.result.servers.length} серверов · формат ${outcome.result.meta?.dialect ?? 'unknown'}`,
    });
  }

  // If the user was connected, re-establish on the freshly imported server:
  // the old endpoint may no longer exist, and staying on a stale server while
  // the UI shows a new one would be a lie.
  if (nextSettings.desiredConnected) {
    const previous = await loadConnection();
    if (previous.phase === 'connected' || previous.phase === 'connecting') {
      await reconcile('settings');
    }
  }
  return outcome.result;
};

const failedImport = (code: ErrorCode, message: string): ImportResult => ({
  ok: false,
  servers: [],
  selectedServerId: null,
  meta: null,
  skipped: { total: 0, unsupported: 0, duplicates: 0 },
  warnings: [],
  error: { code, message },
});

/** Explicit allowlist: a popup message can never inject arbitrary settings keys. */
const applyPatch = (settings: Settings, patch: Partial<Settings>): Settings => ({
  ...settings,
  bypassList: Array.isArray(patch.bypassList)
    ? patch.bypassList
        .slice(0, 50)
        .map((v) => String(v).slice(0, 200))
        .filter((v) => v.length > 0 && !/[\r\n]/.test(v))
    : settings.bypassList,
  connectTimeoutMs:
    typeof patch.connectTimeoutMs === 'number' ? patch.connectTimeoutMs : settings.connectTimeoutMs,
  probeTimeoutMs:
    typeof patch.probeTimeoutMs === 'number' ? patch.probeTimeoutMs : settings.probeTimeoutMs,
  externalProbe: typeof patch.externalProbe === 'boolean' ? patch.externalProbe : settings.externalProbe,
  rememberProxyAuth:
    typeof patch.rememberProxyAuth === 'boolean' ? patch.rememberProxyAuth : settings.rememberProxyAuth,
  subscriptionList: Array.isArray(patch.subscriptionList)
    ? patch.subscriptionList.slice(0, 20).map((f) => ({
        include: String(f.include ?? '').slice(0, 500),
        exclude: String(f.exclude ?? '').slice(0, 500),
        ...(f.origin ? { origin: String(f.origin).slice(0, 200) } : {}),
      }))
    : settings.subscriptionList,
});

/* --------------------------- proxy auth answer -------------------------- */

try {
  chrome.webRequest.onAuthRequired.addListener(
    (details, callback) => {
      // Chrome always passes the callback for asyncBlocking; call it once.
      callback?.(answerAuthChallenge(details) ?? {});
    },
    { urls: ['<all_urls>'] },
    ['asyncBlocking'],
  );
} catch {
  // Older Chrome or a permission revoked at runtime: the connect probe will
  // report "auth_required" honestly instead of pretending to work.
}

/* ------------------------------- events -------------------------------- */

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    await setBadge(await loadConnection());
    await pushNotice({
      kind: 'info',
      title: 'Veil установлен',
      text: 'Вставьте ссылку подписки и нажмите Import. Поддерживаются HTTP/HTTPS/SOCKS4/SOCKS5 прокси.',
    });
  })();
});

chrome.runtime.onStartup.addListener(() => {
  void (async () => {
    await rehydrate();
    await reconcile('startup');
  })();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== KEEPALIVE_ALARM) return;
  // Cheap liveness pass: re-hydrate credentials and confirm that Chrome still
  // holds *our* proxy. A connection that died between popup opens is flipped
  // to "error" instead of showing a stale green badge.
  void (async () => {
    await rehydrate();
    const connection = await loadConnection();
    if (connection.phase !== 'connected') return;
    if (!(await verifyStillOurs(connection))) {
      await setBadge(await loadConnection());
      return;
    }
    const probe = await probeFetch(PROBE_URL, 6_000);
    if (probe.ok) return;

    const failed = failure(
      connection,
      probe.reason === 'timeout' ? 'timeout' : 'probe_failed',
      'Прокси перестал отвечать. Подключение остановлено, чтобы не оставлять браузер без сети.',
    );
    await persistConnection(failed);
    setActiveCredentials(null, null);
    await restoreSystem().catch(() => undefined);
    await pushNotice({ kind: 'error', title: 'Прокси недоступен', text: failed.error?.message });
  })();
});

try {
  chrome.proxy.onProxyError?.addListener?.((details) => {
    if (!details.fatal) return;
    void pushNotice({
      kind: 'warn',
      title: 'Ошибка прокси',
      text: 'Chrome сообщил об ошибке прокси-соединения. Проверьте сервер.',
    });
  });
} catch {
  // onProxyError is unavailable in some Chrome builds.
}

// Rehydrate as early as possible so auth challenges have credentials ready.
void rehydrate();
void (async () => {
  const connection = await loadConnection();
  await setBadge(connection);
  if (connection.phase === 'connected' && !(await verifyStillOurs(connection))) {
    await setBadge(await loadConnection());
  }
})();
