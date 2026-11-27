/**
 * Generic parser for `scheme://` proxy URIs.
 *
 * Supported input shapes:
 *   socks5://user:pass@1.2.3.4:1080#name
 *   socks5://base64(user:pass)@1.2.3.4:1080        (Xray-style userinfo)
 *   http://user:pass@proxy.example.com:8080
 *   socks4://1.2.3.4:1080
 *   hysteria2://auth@host:443/?sni=x#name           (recognised, unsupported by Chrome)
 *
 * Credentials are captured into `auth` for HTTP(S) proxies only; SOCKS
 * credentials cannot be answered through chrome.proxy and are flagged instead.
 * Never throws.
 */

import type { ProxyScheme, ProxyAuth, ServerSource, StoredServer } from '../shared/types.ts';
import { asString, base64UrlToUtf8, fnv1a, isObject, splitHostPort } from '../shared/util.ts';

export interface ParsedUri {
  server: StoredServer;
  /** Extra parameters from the query string, lower-cased keys. */
  params: Record<string, string>;
}

/** Protocols we recognise. Value = whether Chrome can use it as a proxy. */
export const KNOWN_SCHEMES: Record<
  string,
  { supported: boolean; source: ServerSource; scheme?: ProxyScheme; defaultPort: number }
> = {
  http: { supported: true, source: 'http', scheme: 'http', defaultPort: 80 },
  https: { supported: true, source: 'https', scheme: 'https', defaultPort: 443 },
  socks: { supported: true, source: 'socks5', scheme: 'socks5', defaultPort: 1080 },
  socks5: { supported: true, source: 'socks5', scheme: 'socks5', defaultPort: 1080 },
  socks4: { supported: true, source: 'socks4', scheme: 'socks4', defaultPort: 1080 },
  // Recognised by subscriptions but no MV3 API can run these:
  hysteria2: { supported: false, source: 'hy2', defaultPort: 443 },
  hy2: { supported: false, source: 'hy2', defaultPort: 443 },
  tuic: { supported: false, source: 'tuic', defaultPort: 443 },
  vless: { supported: false, source: 'hy2', defaultPort: 443 },
  vmess: { supported: false, source: 'hy2', defaultPort: 443 },
  trojan: { supported: false, source: 'hy2', defaultPort: 443 },
  ss: { supported: false, source: 'hy2', defaultPort: 8388 },
  shadowsocks: { supported: false, source: 'hy2', defaultPort: 8388 },
  wireguard: { supported: false, source: 'hy2', defaultPort: 51820 },
  wg: { supported: false, source: 'hy2', defaultPort: 51820 },
  snell: { supported: false, source: 'hy2', defaultPort: 443 },
  anytls: { supported: false, source: 'hy2', defaultPort: 443 },
  ssh: { supported: false, source: 'hy2', defaultPort: 22 },
};

const MAX_NAME = 80;

/** Strip control characters and clamp length so a hostile payload cannot break the UI. */
export const sanitizeName = (raw: string, fallback: string): string => {
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);
  return cleaned.length > 0 ? cleaned : fallback;
};

const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/** Decode a base64 userinfo. Falls back to "user:pass" literals. */
const decodeUserInfo = (raw: string): ProxyAuth | null => {
  if (raw.includes(':')) {
    const idx = raw.indexOf(':');
    const user = safeDecode(raw.slice(0, idx));
    const pass = safeDecode(raw.slice(idx + 1));
    return user ? { user, pass } : null;
  }
  const decoded = base64UrlToUtf8(raw);
  if (decoded && decoded.includes(':')) {
    const idx = decoded.indexOf(':');
    const user = decoded.slice(0, idx);
    const pass = decoded.slice(idx + 1);
    return user ? { user, pass } : null;
  }
  return null;
};

export type UriParseOutcome =
  | { ok: true; parsed: ParsedUri }
  | {
      ok: false;
      reason: 'not-uri' | 'unknown-scheme' | 'unsupported' | 'bad-address';
      protocol?: string;
    };

/**
 * Parse one line into a server. The returned record keeps credentials in
 * `auth` (service-worker only) and sets `hasInlineAuth` for the UI.
 */
export const parseProxyUri = (line: string): UriParseOutcome => {
  const text = line.trim();
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/(.*)$/s.exec(text);
  if (!match) return { ok: false, reason: 'not-uri' };

  const protocol = match[1]!.toLowerCase();
  if (protocol.length > 16) return { ok: false, reason: 'unknown-scheme' };
  const rest = match[2]!;
  const known = KNOWN_SCHEMES[protocol];
  if (!known) return { ok: false, reason: 'unknown-scheme' };
  if (!known.supported) return { ok: false, reason: 'unsupported', protocol };

  // Fragment = display name. It may legitimately contain anything.
  const hashAt = rest.indexOf('#');
  const beforeHash = hashAt >= 0 ? rest.slice(0, hashAt) : rest;
  const rawName = hashAt >= 0 ? rest.slice(hashAt + 1) : '';

  // Query = transport params (sni, obfs...). Not used by chrome.proxy, but they
  // must not leak into the authority.
  const queryAt = beforeHash.indexOf('?');
  const authorityPart = queryAt >= 0 ? beforeHash.slice(0, queryAt) : beforeHash;
  const rawQuery = queryAt >= 0 ? beforeHash.slice(queryAt + 1) : '';

  const authority = authorityPart.replace(/\/+$/, '');

  let rawAuth: string | null = null;
  let hostPort = authority;
  const at = authority.lastIndexOf('@');
  if (at >= 0) {
    rawAuth = authority.slice(0, at);
    hostPort = authority.slice(at + 1);
  }

  const address = splitHostPort(hostPort, known.defaultPort);
  if (!address) return { ok: false, reason: 'bad-address' };

  const auth = rawAuth ? decodeUserInfo(rawAuth) : null;
  const hasCreds = auth !== null;
  const isSocks = known.scheme === 'socks4' || known.scheme === 'socks5';

  const params: Record<string, string> = {};
  if (rawQuery) {
    for (const pair of rawQuery.split('&').slice(0, 40)) {
      const eq = pair.indexOf('=');
      const k = safeDecode(eq >= 0 ? pair.slice(0, eq) : pair).toLowerCase();
      const v = safeDecode(eq >= 0 ? pair.slice(eq + 1) : '');
      if (/^[a-z0-9_-]{1,32}$/.test(k)) params[k] = v.slice(0, 200);
    }
  }

  const fallbackName = `${known.source.toUpperCase()} ${address.host}:${address.port}`;
  const name = sanitizeName(safeDecode(rawName), fallbackName);
  const note = buildNote(protocol, params);

  const server: StoredServer = {
    id: fnv1a(`${known.scheme}|${address.host}|${address.port}|${name}`),
    name,
    group: extractGroup(name),
    scheme: known.scheme!,
    host: address.host,
    port: address.port,
    source: known.source,
    hasInlineAuth: hasCreds,
    // Chrome can answer HTTP(S) proxy auth via onAuthRequired, but not SOCKS.
    unsupportedAuth: hasCreds && isSocks,
    auth: hasCreds && !isSocks ? auth : null,
    ...(note ? { note } : {}),
  };

  return { ok: true, parsed: { server, params } };
};

/** "🇳🇱 NL · AMS-1" -> "🇳🇱 NL"; null when no separator. */
export const extractGroup = (name: string): string | null => {
  const idx = name.search(/[|·•—–/]/);
  if (idx <= 0) return null;
  const group = name.slice(0, idx).trim();
  return group.length > 0 && group.length <= 40 ? group : null;
};

const buildNote = (protocol: string, params: Record<string, string>): string | undefined => {
  const parts: string[] = [];
  if (protocol === 'https') parts.push('TLS-прокси');
  const sni = params['sni'] ?? params['peer'];
  if (sni && /^[a-zA-Z0-9.-]{1,253}$/.test(sni)) parts.push(`SNI ${sni}`);
  const obfs = params['obfs'] ?? params['type'];
  if (obfs && /^[a-z-]{1,20}$/.test(obfs)) parts.push(obfs);
  return parts.length ? parts.join(' · ') : undefined;
};

/** Deduplicate by endpoint, preferring the first (usually best-named) entry. */
export const dedupeServers = <T extends { scheme: string; host: string; port: number }>(servers: T[]): T[] => {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const server of servers) {
    const key = `${server.scheme}|${server.host}|${server.port}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(server);
  }
  return out;
};

export interface JsonServerOptions {
  /** How many credentials are acceptable: only HTTP is. */
  allowAuth: boolean;
}

/**
 * Interpret an arbitrary JSON/YAML-mapping entry (Clash / sing-box / v2rayN).
 * Returns null when it is not a proxy Chrome can use.
 */
export const serverFromMap = (
  entry: Record<string, unknown>,
  index: number,
): StoredServer | null => {
  const type = (asString(entry['type']) ?? asString(entry['protocol']) ?? '').toLowerCase();
  if (!type) return null;

  const name = sanitizeName(
    asString(entry['name']) ?? asString(entry['tag']) ?? asString(entry['remarks']) ?? `Сервер ${index + 1}`,
    `Сервер ${index + 1}`,
  );

  const hostRaw = asString(entry['server']) ?? asString(entry['host']) ?? asString(entry['address']);
  const portRaw = entry['port'] ?? entry['server_port'];
  const port = typeof portRaw === 'number' ? portRaw : Number(asString(portRaw));
  if (!hostRaw || !Number.isInteger(port) || port <= 0 || port > 65535) return null;
  if (!/^[a-zA-Z0-9.:[\]_-]+$/.test(hostRaw)) return null;

  let scheme: ProxyScheme;
  let source: ServerSource;
  if (type === 'https') {
    scheme = 'https';
    source = 'https';
  } else if (type === 'http') {
    scheme = 'http';
    source = 'http';
  } else if (type === 'socks4') {
    scheme = 'socks4';
    source = 'socks4';
  } else if (type === 'socks' || type === 'socks5') {
    scheme = 'socks5';
    source = 'socks5';
  } else {
    return null;
  }

  const user = asString(entry['username']) ?? asString(entry['user']);
  const pass = asString(entry['password']) ?? asString(entry['pass']);
  const hasAuth = Boolean(user);
  const isSocks = scheme === 'socks4' || scheme === 'socks5';
  const auth: ProxyAuth | null =
    hasAuth && !isSocks ? { user: (user ?? '').slice(0, 256), pass: (pass ?? '').slice(0, 256) } : null;

  return {
    id: fnv1a(`${scheme}|${hostRaw}|${port}|${name}`),
    name,
    group: extractGroup(name),
    scheme,
    host: hostRaw.toLowerCase(),
    port,
    source,
    hasInlineAuth: hasAuth,
    unsupportedAuth: hasAuth && isSocks,
    auth,
  };
};

export const isProxyMap = (value: unknown): value is Record<string, unknown> =>
  isObject(value) &&
  (typeof value['type'] === 'string' || typeof value['protocol'] === 'string');
