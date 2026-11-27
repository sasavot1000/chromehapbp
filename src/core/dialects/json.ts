/**
 * JSON subscriptions.
 *
 * Recognised container shapes (all common in the wild):
 *   [ {...}, {...} ]                       flat list of proxy objects
 *   { "proxies": [ ... ] }                Clash-compatible JSON
 *   { "servers": [ ... ] }                v2rayN / custom panels
 *   { "outbounds": [ ... ] }              sing-box (type/server/server_port)
 *   { "outbounds": [ {protocol, settings} ] }  v2rayN full config
 *
 * Unrecognised objects are ignored, never trusted.
 */

import type { DialectParseResult, StoredServer } from '../../shared/types.ts';
import { asString, isObject } from '../../shared/util.ts';
import { serverFromMap } from '../uri.ts';

const MAX_ENTRIES = 3000;
const UNSUPPORTED_PROTOCOLS = new Set([
  'vless',
  'vmess',
  'trojan',
  'shadowsocks',
  'ss',
  'hysteria',
  'hysteria2',
  'hy2',
  'tuic',
  'wireguard',
  'warp',
  'snell',
  'anytls',
  'ssh',
  'socks+...',
]);

export interface JsonParseOutcome extends DialectParseResult {
  /** null when this JSON is not a subscription at all. */
  recognised: boolean;
}

const collectEntries = (root: unknown): { entries: unknown[]; kind: string } | null => {
  if (Array.isArray(root)) return { entries: root, kind: 'array' };
  if (!isObject(root)) return null;

  for (const key of ['proxies', 'servers', 'outbounds', 'proxy', 'items']) {
    const value = root[key];
    if (Array.isArray(value)) {
      return { entries: value, kind: key };
    }
  }
  return null;
};

/** v2rayN style: {protocol:"socks", settings:{servers:[{address, port}]}} */
const fromV2rayOutbound = (entry: unknown): StoredServer | null => {
  if (!isObject(entry)) return null;
  const protocol = (asString(entry['protocol']) ?? '').toLowerCase();
  const settings = entry['settings'];
  if (!isObject(settings)) return null;
  const servers = settings['servers'];
  if (!Array.isArray(servers)) return null;

  const mapped = protocol === 'socks' ? 'socks5' : protocol === 'http' ? 'http' : null;
  if (!mapped) return null;

  const first = servers[0];
  if (!isObject(first)) return null;
  return serverFromMap(
    {
      type: mapped,
      name: asString(entry['tag']) ?? mapped.toUpperCase(),
      server: asString(first['address']),
      port: first['port'],
      username: first['users'] ? undefined : undefined,
    },
    0,
  );
};

export const parseJsonSubscription = (text: string): JsonParseOutcome | null => {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return null;
  }

  const container = collectEntries(root);
  if (!container) return null;

  const servers: StoredServer[] = [];
  const reasons = new Map<string, number>();
  let ignored = 0;
  let unsupported = 0;
  const seen = new Set<string>();

  for (const entry of container.entries.slice(0, MAX_ENTRIES)) {
    const direct = isObject(entry) ? serverFromMap(entry, servers.length) : null;
    if (direct) {
      const key = `${direct.scheme}|${direct.host}|${direct.port}`;
      if (seen.has(key)) {
        ignored++;
        continue;
      }
      seen.add(key);
      servers.push(direct);
      continue;
    }

    const v2 = fromV2rayOutbound(entry);
    if (v2) {
      const key = `${v2.scheme}|${v2.host}|${v2.port}`;
      if (!seen.has(key)) {
        seen.add(key);
        servers.push(v2);
      } else ignored++;
      continue;
    }

    const type = isObject(entry) ? (asString(entry['type']) ?? asString(entry['protocol']) ?? '').toLowerCase() : '';
    if (type && UNSUPPORTED_PROTOCOLS.has(type)) {
      unsupported++;
      reasons.set(type, (reasons.get(type) ?? 0) + 1);
    } else {
      ignored++;
    }
  }

  const title =
    isObject(root) && typeof root['title'] === 'string'
      ? root['title']
      : isObject(root) && typeof root['name'] === 'string'
        ? root['name']
        : null;

  return {
    recognised: servers.length > 0 || unsupported > 0 || container.entries.length > 0,
    servers,
    unsupported: {
      count: unsupported,
      reasons: [...reasons.entries()].map(([proto, n]) => `${proto}: ${n}`),
    },
    ignored,
    seenProtocols: [...reasons.keys()],
    title,
  };
};
