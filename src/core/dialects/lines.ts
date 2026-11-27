/**
 * Line / base64 dialects — what most subscription providers return:
 *   - plain text, one proxy URI per line;
 *   - base64 of such text (standard or url-safe, with or without padding).
 *
 * Everything is treated as untrusted text: length caps, control-char stripping
 * and a strict per-line parser.
 */

import type { DialectParseResult, StoredServer } from '../../shared/types.ts';
import { base64UrlToUtf8 } from '../../shared/util.ts';
import { dedupeServers, parseProxyUri } from '../uri.ts';

const MAX_TEXT = 2 * 1024 * 1024;
const MAX_LINES = 5000;

export const looksLikeBase64 = (text: string): boolean => {
  const compact = text.trim().replace(/\s+/g, '');
  if (compact.length < 16 || compact.length > MAX_TEXT) return false;
  if (!/^[A-Za-z0-9+/_=-]+$/.test(compact)) return false;
  // Base64 text never contains "://" and must decode to UTF-8 we can read.
  if (compact.includes('://')) return false;
  const decoded = base64UrlToUtf8(compact);
  return decoded !== null && looksLikeLineList(decoded);
};

export const looksLikeLineList = (text: string): boolean =>
  /(^|\n)\s*[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(text);

/** Decode the payload body if it is base64, otherwise return as-is. */
export const normalizePayload = (text: string): { text: string; wasBase64: boolean } => {
  const trimmed = text.trim();
  if (!trimmed) return { text: '', wasBase64: false };
  if (looksLikeLineList(trimmed)) return { text: trimmed, wasBase64: false };

  const compact = trimmed.replace(/\s+/g, '');
  if (compact.length >= 16 && /^[A-Za-z0-9+/_=-]+$/.test(compact)) {
    const decoded = base64UrlToUtf8(compact);
    if (decoded && looksLikeLineList(decoded)) {
      return { text: decoded, wasBase64: true };
    }
  }
  return { text: trimmed, wasBase64: false };
};

export const parseLinesSubscription = (rawText: string): DialectParseResult => {
  const { text } = normalizePayload(rawText.slice(0, MAX_TEXT));
  const servers: StoredServer[] = [];
  const reasons = new Map<string, number>();
  let unsupported = 0;
  let ignored = 0;

  const lines = text.split(/\r?\n/).slice(0, MAX_LINES);
  for (const line of lines) {
    const value = line.trim();
    if (!value || value.startsWith('#') || value.startsWith('//')) continue;

    const outcome = parseProxyUri(value);
    if (outcome.ok) {
      servers.push(outcome.parsed.server);
    } else if (outcome.reason === 'unsupported') {
      unsupported++;
      const protocol = outcome.protocol ?? 'unknown';
      reasons.set(protocol, (reasons.get(protocol) ?? 0) + 1);
    } else {
      ignored++;
    }
  }

  return {
    servers: dedupeServers(servers),
    unsupported: {
      count: unsupported,
      reasons: [...reasons.entries()].map(([proto, n]) => `${proto}: ${n}`),
    },
    ignored,
    seenProtocols: [...reasons.keys()],
  };
};
