/**
 * Pure translation layer: our neutral `ProxyServer` -> chrome.proxy.ProxyConfig.
 *
 * Keeping this pure makes the mapping obvious and unit testable: the service
 * worker itself performs no clever logic beyond calling the API.
 */

import type { StoredServer, ProxyServer, Settings } from '../shared/types.ts';

export interface ChromeProxyConfig {
  mode: 'fixed_servers' | 'direct' | 'system';
  rules?: {
    singleProxy: { scheme: string; host: string; port: number };
    bypassList: string[];
  };
}

export const buildProxyConfig = (server: StoredServer, settings: Settings): ChromeProxyConfig => ({
  mode: 'fixed_servers',
  rules: {
    singleProxy: {
      scheme: server.scheme,
      host: server.host,
      port: server.port,
    },
    bypassList: [...settings.bypassList],
  },
});

/** What we restore on disconnect: hand the setting back to Chrome/OS. */
export const DIRECT_CONFIG: ChromeProxyConfig = { mode: 'system' };

/** Seconds a PAC/fixed proxy result stays cached; used for the notice text. */
export const PROXY_SCHEMES_CHROME_CAN_USE: ProxyServer['scheme'][] = [
  'http',
  'https',
  'socks4',
  'socks5',
];

export const serverEndpoint = (server: ProxyServer): string =>
  `${server.host}:${server.port}`;

export const serverMatchesConfig = (
  server: StoredServer,
  effective: unknown,
): boolean => {
  if (typeof effective !== 'object' || effective === null) return false;
  const config = effective as { mode?: unknown; rules?: unknown };
  if (config.mode !== 'fixed_servers') return false;
  const rules = config.rules as { singleProxy?: { host?: unknown; port?: unknown; scheme?: unknown } } | undefined;
  const proxy = rules?.singleProxy;
  if (!proxy) return false;
  const host = String(proxy.host ?? '').toLowerCase();
  const port = Number(proxy.port ?? 0);
  const scheme = String(proxy.scheme ?? '');
  return host === server.host.toLowerCase() && port === server.port && scheme === server.scheme;
};

/** Human label used in UI chips. */
export const schemeLabel = (server: ProxyServer): string => {
  switch (server.source) {
    case 'http':
      return 'HTTP';
    case 'https':
      return 'HTTPS';
    case 'socks5':
      return 'SOCKS5';
    case 'socks4':
      return 'SOCKS4';
    default:
      return server.scheme.toUpperCase();
  }
};
