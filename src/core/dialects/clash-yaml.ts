/**
 * Minimal YAML reader for Clash / mihomo style subscription configs.
 *
 * We deliberately do NOT pull in a YAML library: the payload is untrusted and
 * we only need the `proxies:` list with flat scalar keys. A ~150 line reader
 * with no anchors, no multi-document, no tags and hard limits is smaller and
 * far easier to audit than a full parser.
 *
 * Understood shapes:
 *
 *   proxies:
 *     - name: "🇳🇱 NL"
 *       type: socks5
 *       server: 1.2.3.4
 *       port: 1080
 *       username: u
 *       password: p
 *     - {name: "US", type: http, server: proxy.example.com, port: 8080}
 */

import { isObject } from '../../shared/util.ts';

export type YamlMap = Record<string, string>;

const MAX_LINE = 4096;
const MAX_ENTRIES = 2000;

/** Remove an inline `# comment` that is not inside quotes. */
const stripComment = (line: string): string => {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) {
      // toggles only when not escaped
      let escapes = 0;
      for (let j = i - 1; j >= 0 && line[j] === '\\'; j--) escapes++;
      if (escapes % 2 === 0) inDouble = !inDouble;
    } else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(line[i - 1]!))) {
      return line.slice(0, i);
    }
  }
  return line;
};

/** Parse a scalar: unquote, trim, coerce nothing (we keep strings). */
export const parseScalar = (raw: string): string => {
  const value = raw.trim();
  if (value.length === 0) return '';
  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
    try {
      return JSON.parse(value) as string;
    } catch {
      return value.slice(1, -1);
    }
  }
  if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
};

/** Split a flow mapping body `a: 1, b: "x,y"` respecting quotes and nesting. */
const splitFlow = (body: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let quote: '"' | "'" | null = null;
  let current = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (quote) {
      current += ch;
      if (ch === quote && body[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '{' || ch === '[') depth++;
    if (ch === '}' || ch === ']') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts;
};

/** Parse one `key: value` line into a pair, or null. */
const parseKeyValue = (text: string): [string, string] | null => {
  const idx = findColon(text);
  if (idx <= 0) return null;
  const key = text.slice(0, idx).trim().toLowerCase();
  if (!/^[a-z0-9_-]+$/.test(key)) return null;
  return [key, parseScalar(text.slice(idx + 1))];
};

const findColon = (text: string): number => {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === ':' && !inSingle && !inDouble) {
      // a URL like `server: https://x` would have "https:" first — require
      // the colon to be followed by whitespace or end of line
      const next = text[i + 1];
      if (next === undefined || /\s/.test(next)) return i;
    }
  }
  return -1;
};

const parseFlowMap = (body: string): YamlMap => {
  const map: YamlMap = {};
  for (const part of splitFlow(body)) {
    const pair = parseKeyValue(part.trim());
    if (pair) map[pair[0]] = pair[1];
  }
  return map;
};

export interface YamlSection {
  items: YamlMap[];
  /** Keys that are not a supported proxy type are reported through this. */
  truncated: boolean;
}

/**
 * Extract the list found under `proxies:` (also accepts `proxy:` / `Proxy:`).
 * Returns null when the document has no proxies section at all.
 */
export const parseClashProxies = (text: string): YamlSection | null => {
  const rawLines = text.split(/\r?\n/);
  if (rawLines.length > 20000) return null;

  const lines = rawLines
    .slice(0, 20000)
    .map((line) => (line.length > MAX_LINE ? line.slice(0, MAX_LINE) : stripComment(line)))
    .filter((line) => line.trim().length > 0 && !line.trim().startsWith('%'));

  let sectionIndent = -1;
  let itemIndent = -1;
  const items: YamlMap[] = [];
  let current: YamlMap | null = null;
  let truncated = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();

    if (sectionIndent === -1) {
      if (/^(proxies|proxy)\s*:\s*$/i.test(trimmed)) {
        sectionIndent = indent;
        continue;
      }
      const flow = /^(proxies|proxy)\s*:\s*\[(.*)\]\s*$/i.exec(trimmed);
      if (flow) {
        const body = flow[2] ?? '';
        if (!body.trim()) return { items: [], truncated: false };
        const items = parseFlowSequence(body);
        return { items, truncated: false };
      }
      continue;
    }

    // A line at or above the section indent that is not a list item closes it.
    if (indent <= sectionIndent) {
      if (!trimmed.startsWith('-')) break;
    }
    if (!trimmed.startsWith('-')) {
      // continuation of the current mapping
      if (current) {
        const pair = parseKeyValue(trimmed);
        if (pair && !(pair[0] in current)) current[pair[0]] = pair[1];
      }
      continue;
    }

    // New list item.
    if (itemIndent === -1) itemIndent = indent;
    if (items.length >= MAX_ENTRIES) {
      truncated = true;
      break;
    }
    const inline = trimmed.slice(1).trim();
    if (inline.startsWith('{') && inline.endsWith('}')) {
      current = parseFlowMap(inline.slice(1, -1));
      items.push(current);
      current = null;
      continue;
    }
    current = {};
    if (inline) {
      const pair = parseKeyValue(inline);
      if (pair) current[pair[0]] = pair[1];
    }
    items.push(current);
  }

  if (sectionIndent === -1) {
    // Some providers emit a bare list of mappings without the key.
    if (lines.some((l) => /^-\s*\{?\s*(type|name)\s*:/i.test(l.trimStart()))) {
      const bare = parseBareList(lines);
      return bare ? { items: bare, truncated } : null;
    }
    return null;
  }
  return { items: items.filter((item) => Object.keys(item).length > 0), truncated };
};

/** `[{a: 1}, {b: 2}]` → maps. Tolerant of nested braces inside values. */
const parseFlowSequence = (body: string): YamlMap[] => {
  const items: YamlMap[] = [];
  let depth = 0;
  let quote: '"' | "'" | null = null;
  let current = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (quote) {
      current += ch;
      if (ch === quote && body[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '{') {
      if (depth > 0) current += ch;
      depth++;
      if (depth === 1) continue;
    }
    if (ch === '}') {
      depth--;
      if (depth === 0) {
        const map = parseFlowMap(current);
        if (Object.keys(map).length) items.push(map);
        current = '';
        continue;
      }
      current += ch;
      continue;
    }
    if (depth === 0) continue;
    current += ch;
  }
  return items;
};

const parseBareList = (lines: string[]): YamlMap[] => {
  const items: YamlMap[] = [];
  let current: YamlMap | null = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('-')) {
      const inline = trimmed.slice(1).trim();
      current = {};
      if (inline.startsWith('{') && inline.endsWith('}')) {
        Object.assign(current, parseFlowMap(inline.slice(1, -1)));
      } else {
        const pair = parseKeyValue(inline);
        if (pair) current[pair[0]] = pair[1];
      }
      items.push(current);
    } else if (current) {
      const pair = parseKeyValue(trimmed);
      if (pair && !(pair[0] in current)) current[pair[0]] = pair[1];
    }
  }
  return items;
};

/** True when a JSON/YAML object looks like a Clash proxy entry. */
export const isClashProxyMap = (value: unknown): value is Record<string, string> => {
  if (!isObject(value)) return false;
  return typeof value['type'] === 'string' && (typeof value['server'] === 'string' || typeof value['name'] === 'string');
};
