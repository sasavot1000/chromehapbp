/**
 * Dialect registry.
 *
 * Adding support for a new subscription format = create a module exporting a
 * `DialectAdapter`, then register it here. Nothing else in the extension needs
 * to change: the service worker, the UI and the storage layer all work with
 * the neutral `ProxyServer` shape.
 */

import type { DialectAdapter, DialectParseResult } from '../../shared/types.ts';
import { dedupeServers } from '../uri.ts';
import { looksLikeClash, parseClashSubscription } from './clash.ts';
import { parseJsonSubscription } from './json.ts';
import { looksLikeBase64, looksLikeLineList, parseLinesSubscription } from './lines.ts';

export const clashDialect: DialectAdapter = {
  id: 'clash-yaml',
  label: 'Clash / mihomo YAML',
  matches: (text) => looksLikeClash(text),
  parse: (text) => parseClashSubscription(text) ?? emptyResult(),
};

/** JSON needs parsing to be sure; the matcher is intentionally cheap. */
export const jsonDialect: DialectAdapter = {
  id: 'json',
  label: 'JSON (Clash / v2rayN / sing-box)',
  matches: (text) => {
    const t = text.trim();
    return (t.startsWith('[') || t.startsWith('{')) && t.length < 4 * 1024 * 1024;
  },
  parse: (text) => {
    const result = parseJsonSubscription(text);
    if (!result) return emptyResult();
    return {
      servers: result.servers,
      unsupported: result.unsupported,
      ignored: result.ignored,
      seenProtocols: result.seenProtocols,
      ...(result.title ? { title: result.title } : {}),
    };
  },
};

export const linesDialect: DialectAdapter = {
  id: 'lines',
  label: 'URI-список / base64',
  matches: (text) => looksLikeLineList(text) || looksLikeBase64(text),
  parse: (text) => parseLinesSubscription(text),
};

const emptyResult = (): DialectParseResult => ({
  servers: [],
  unsupported: { count: 0, reasons: [] },
  ignored: 0,
  seenProtocols: [],
});

/** Ordered: most specific first. */
export const DIALECTS: DialectAdapter[] = [jsonDialect, clashDialect, linesDialect];

export interface DetectResult {
  dialect: string;
  result: DialectParseResult;
  /** All dialects whose matcher fired — useful for diagnostics. */
  tried: string[];
}

/**
 * Run detection over the payload. Never throws; a payload that matches no
 * dialect yields an empty result with dialect "unknown".
 */
export const detectAndParse = (text: string): DetectResult => {
  const tried: string[] = [];
  for (const dialect of DIALECTS) {
    let matched = false;
    try {
      matched = dialect.matches(text);
    } catch {
      matched = false;
    }
    if (!matched) continue;
    tried.push(dialect.id);
    try {
      const result = dialect.parse(text);
      if (result.servers.length > 0 || result.unsupported.count > 0 || result.ignored > 0) {
        return {
          dialect: dialect.id,
          result: { ...result, servers: dedupeServers(result.servers) },
          tried,
        };
      }
    } catch {
      // A broken dialect must not kill the import.
    }
  }
  return { dialect: 'unknown', result: emptyResult(), tried };
};
