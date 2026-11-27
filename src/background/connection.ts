/**
 * Connection orchestration.
 *
 * Sequence (never skipped, never faked):
 *
 *   capability  chrome.proxy exists and this extension may control it
 *   apply       chrome.proxy.settings.set(fixed_servers -> selected server)
 *   settings    get() reports fixed_servers with our endpoint and
 *               levelOfControl === controlled_by_this_extension
 *   probe       an HTTPS request to a 204 endpoint completes while the proxy is
 *               in force — a dead proxy makes this fail, Chrome does not
 *               silently fall back to DIRECT for fixed proxies
 *   external    optional: read the egress IP and compare it with the direct IP
 *
 * On any failure the proxy is rolled back and the state stays disconnected.
 */

import type {
  CheckStep,
  ErrorCode,
  Settings,
  StoredServer,
} from '../shared/types.ts';
import { buildProxyConfig } from '../core/proxy-config.ts';
import { setActiveCredentials } from './credentials.ts';
import { explainReason, probeEgressIp, probeFetch, PROBE_URL } from './probe.ts';

export interface ConnectResult {
  ok: boolean;
  steps: CheckStep[];
  levelOfControl: string | null;
  publicIp: string | null;
  error: { code: ErrorCode; message: string } | null;
}

export const hasProxyApi = (): boolean =>
  typeof chrome !== 'undefined' &&
  typeof chrome.proxy !== 'undefined' &&
  Boolean(chrome.proxy?.settings);

export const readEffective = async (): Promise<{ value: unknown; levelOfControl: string | null }> => {
  const got = await chrome.proxy.settings.get({ incognito: false });
  const level = (got as unknown as { levelOfControl?: string }).levelOfControl ?? null;
  return { value: got.value, levelOfControl: level };
};

export const matchesEndpoint = (server: StoredServer, value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false;
  const config = value as { mode?: unknown; rules?: { singleProxy?: Record<string, unknown> } };
  if (config.mode !== 'fixed_servers') return false;
  const proxy = config.rules?.singleProxy;
  if (!proxy) return false;
  return (
    String(proxy['host'] ?? '').toLowerCase() === server.host &&
    Number(proxy['port'] ?? 0) === server.port &&
    String(proxy['scheme'] ?? '') === server.scheme
  );
};

/** Hand proxy control back to Chrome / the operating system. */
export const restoreSystem = async (): Promise<boolean> => {
  if (!hasProxyApi()) return false;
  try {
    await chrome.proxy.settings.clear({ scope: 'regular' });
    return true;
  } catch {
    try {
      await chrome.proxy.settings.set({ value: { mode: 'system' } as never, scope: 'regular' });
      return true;
    } catch {
      return false;
    }
  }
};

/** Reads the egress IP *before* touching the proxy (used for the comparison). */
/**
 * Direct egress IP, read *before* any proxy is applied.
 * Returns null when it cannot be determined (offline, blocked): the connect
 * flow then simply skips the comparison instead of failing.
 */
export const readDirectIp = async (timeoutMs: number): Promise<string | null> => {
  const result = await probeEgressIp(Math.min(timeoutMs, 4_000));
  return result.ok ? result.ip : null;
};

export interface ConnectOptions {
  settings: Settings;
  server: StoredServer;
  /** Direct IP captured before the proxy was applied. */
  directIp: string | null;
}

export const connect = async (options: ConnectOptions): Promise<ConnectResult> => {
  const { settings, server } = options;
  const steps: CheckStep[] = [];

  if (!hasProxyApi()) {
    return {
      ok: false,
      steps: [{ name: 'capability', ok: false, detail: 'chrome.proxy отсутствует' }],
      levelOfControl: null,
      publicIp: null,
      error: {
        code: 'proxy_unavailable',
        message:
          'Chrome не предоставил API proxy. Расширение работает только в настольном Chrome/Chromium (не в Android/iOS).',
      },
    };
  }
  steps.push({ name: 'capability', ok: true });

  // Save credentials for the auth listener before the challenge can arrive.
  setActiveCredentials(server.auth, server);

  try {
    await chrome.proxy.settings.set({
      value: buildProxyConfig(server, settings) as never,
      scope: 'regular',
    });
  } catch (error) {
    setActiveCredentials(null, null);
    return {
      ok: false,
      steps: [...steps, { name: 'apply', ok: false, detail: 'settings.set rejected' }],
      levelOfControl: null,
      publicIp: null,
      error: {
        code: 'proxy_unavailable',
        message: `Chrome отклонил прокси-настройку: ${truncate(errorMessage(error))}`,
      },
    };
  }

  // Confirm the effective value, with a short propagation window.
  const deadline = Date.now() + Math.min(settings.connectTimeoutMs, 8_000);
  let level: string | null = null;
  for (;;) {
    let effective: { value: unknown; levelOfControl: string | null };
    try {
      effective = await readEffective();
    } catch {
      effective = { value: null, levelOfControl: null };
    }
    level = effective.levelOfControl;

    if (level === 'not_controllable') {
      await restoreSystem();
      setActiveCredentials(null, null);
      return {
        ok: false,
        steps: [...steps, { name: 'apply', ok: true }, { name: 'settings', ok: false, detail: level }],
        levelOfControl: level,
        publicIp: null,
        error: {
          code: 'proxy_unavailable',
          message: 'Прокси в этом Chrome не контролируется расширениями (политика устройства).',
        },
      };
    }
    if (level === 'controlled_by_other_extensions') {
      await restoreSystem();
      setActiveCredentials(null, null);
      return {
        ok: false,
        steps: [...steps, { name: 'apply', ok: true }, { name: 'settings', ok: false, detail: level }],
        levelOfControl: level,
        publicIp: null,
        error: {
          code: 'proxy_unavailable',
          message: 'Прокси-настройками управляет другое расширение. Отключите его и попробуйте снова.',
        },
      };
    }
    if (matchesEndpoint(server, effective.value)) break;
    if (Date.now() > deadline) {
      await restoreSystem();
      setActiveCredentials(null, null);
      return {
        ok: false,
        steps: [...steps, { name: 'apply', ok: true }, { name: 'settings', ok: false, detail: 'value_mismatch' }],
        levelOfControl: level,
        publicIp: null,
        error: {
          code: 'proxy_not_applied',
          message: 'Chrome принял настройку, но не применил её. Попробуйте переподключиться.',
        },
      };
    }
    await sleep(200);
  }
  steps.push({ name: 'apply', ok: true }, { name: 'settings', ok: true });

  // Real traffic test through the applied proxy.
  const probe = await probeFetch(PROBE_URL, settings.probeTimeoutMs);
  if (!probe.ok) {
    await restoreSystem();
    setActiveCredentials(null, null);

    if (probe.reason === 'auth_required' && !server.auth) {
      return {
        ok: false,
        steps: [...steps, { name: 'probe', ok: false, detail: 'auth_required' }],
        levelOfControl: level,
        publicIp: null,
        error: {
          code: 'unsupported_auth',
          message:
            'Прокси требует логин и пароль. Добавьте их в ссылке подписки (http://user:pass@host:port) — для SOCKS5 Chrome не умеет передавать авторизацию.',
        },
      };
    }
    if (probe.reason === 'auth_required' && server.auth) {
      return {
        ok: false,
        steps: [...steps, { name: 'probe', ok: false, detail: 'auth_rejected' }],
        levelOfControl: level,
        publicIp: null,
        error: {
          code: 'unsupported_auth',
          message: 'Прокси отклонил сохранённые логин/пароль. Проверьте учётные данные в подписке.',
        },
      };
    }
    return {
      ok: false,
      steps: [...steps, { name: 'probe', ok: false, detail: probe.reason ?? 'failed' }],
      levelOfControl: level,
      publicIp: null,
      error: {
        code: probe.reason === 'timeout' ? 'timeout' : 'probe_failed',
        message: `Прокси применён, но запрос через него не прошёл: ${explainReason(probe.reason)}.`,
      },
    };
  }
  steps.push({ name: 'probe', ok: true, detail: `${probe.ms} ms` });

  // Optional proof: egress IP must differ from the direct IP when known.
  let publicIp: string | null = null;
  if (settings.externalProbe) {
    const external = await probeEgressIp(settings.probeTimeoutMs);
    if (external.ok && external.ip) {
      publicIp = external.ip;
      if (options.directIp && options.directIp === external.ip && !isLoopbackEndpoint(server)) {
        // A proxy can legitimately share the egress IP (transparent/LAN proxy),
        // so this is a warning, not a failure.
        steps.push({ name: 'external', ok: false, detail: 'ip_unchanged' });
      } else {
        steps.push({ name: 'external', ok: true, detail: external.ip });
      }
    } else {
      steps.push({ name: 'external', ok: false, detail: external.reason ?? 'unavailable' });
    }
  }

  return { ok: true, steps, levelOfControl: level, publicIp, error: null };
};

const isLoopbackEndpoint = (server: StoredServer): boolean =>
  server.host === 'localhost' || server.host === '127.0.0.1' || server.host === '::1' || server.host === '[::1]';

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const truncate = (value: string): string => (value.length > 160 ? `${value.slice(0, 157)}...` : value);
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
