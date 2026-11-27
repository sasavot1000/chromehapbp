/**
 * Clash / mihomo YAML dialect.
 * Uses the hardened mini-YAML reader and reuses the JSON object mapping.
 */

import type { DialectParseResult, StoredServer } from '../../shared/types.ts';
import { serverFromMap } from '../uri.ts';
import { parseClashProxies } from './clash-yaml.ts';

const UNSUPPORTED = new Set([
  'ss',
  'ssr',
  'vmess',
  'vless',
  'trojan',
  'hysteria',
  'hysteria2',
  'tuic',
  'wireguard',
  'snell',
  'anytls',
  'ssh',
  'mieru',
]);

export const looksLikeClash = (text: string): boolean => /(^|\n)\s*proxies\s*:/i.test(text);

export const parseClashSubscription = (text: string): DialectParseResult | null => {
  const section = parseClashProxies(text);
  if (!section) return null;

  const servers: StoredServer[] = [];
  const reasons = new Map<string, number>();
  let unsupported = 0;
  let ignored = 0;
  const seen = new Set<string>();

  for (const item of section.items) {
    const server = serverFromMap(item, servers.length);
    if (server) {
      const key = `${server.scheme}|${server.host}|${server.port}`;
      if (seen.has(key)) {
        ignored++;
        continue;
      }
      seen.add(key);
      servers.push(server);
      continue;
    }
    const type = (item['type'] ?? '').toLowerCase();
    if (type && UNSUPPORTED.has(type)) {
      unsupported++;
      reasons.set(type, (reasons.get(type) ?? 0) + 1);
    } else {
      ignored++;
    }
  }

  if (section.truncated) {
    reasons.set('truncated', 1);
  }

  return {
    servers,
    unsupported: {
      count: unsupported,
      reasons: [...reasons.entries()].map(([proto, n]) => `${proto}: ${n}`),
    },
    ignored,
    seenProtocols: [...reasons.keys()],
  };
};
