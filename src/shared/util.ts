/**
 * Small, dependency-free helpers shared by every layer.
 * Kept free of chrome.* so it can be unit tested in Node.
 */

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export const asString = (v: unknown): string | null =>
  typeof v === 'string' ? v : null;

/** Clamp a number into [min, max] with a fallback for NaN. */
export const clamp = (n: number, min: number, max: number): number =>
  Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : min;

/** Timeout helper that never leaks the underlying timer. */
export const withTimeout = async <T>(
  promise: Promise<T>,
  ms: number,
  onTimeout: () => Error,
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(onTimeout()), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

export const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Strip credentials from a URL for logging/display:
 * "https://user:pass@host:8080/path?token=abc" -> "https://host:8080"
 */
export const redactUrl = (raw: string): string => {
  try {
    const u = new URL(raw);
    return `${u.protocol}//${u.host}`;
  } catch {
    return 'invalid-url';
  }
};

/** Short fingerprint so we can compare links without ever storing them. */
export const sha256Hex = async (text: string): Promise<string> => {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

/** 32-bit FNV-1a — used for stable, non-secret local ids. */
export const fnv1a = (text: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
};

/** Safe base64url decoder that understands UTF-8 payloads. */
export const base64UrlToUtf8 = (input: string): string | null => {
  try {
    const normalised = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalised + '='.repeat((4 - (normalised.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return decoded;
  } catch {
    return null;
  }
};

export const utf8ToBase64Url = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/**
 * Parse a `host:port` pair. Supports [ipv6]:port, bare IPv6 with a trailing
 * port only when bracketed (bare IPv6 without port is accepted too).
 */
export const splitHostPort = (
  raw: string,
  defaultPort: number,
): { host: string; port: number } | null => {
  const value = raw.trim();
  if (!value) return null;

  // [2001:db8::1]:443
  const bracket = /^\[([0-9a-fA-F:.]+)\](?::(\d{1,5}))?$/.exec(value);
  if (bracket) {
    const port = bracket[2] ? Number(bracket[2]) : defaultPort;
    return validPort(port) ? { host: bracket[1]!.toLowerCase(), port } : null;
  }

  // Count colons to distinguish IPv6 without brackets from host:port.
  const colons = value.split(':').length - 1;
  if (colons > 1) {
    return validPort(defaultPort) ? { host: value.toLowerCase(), port: defaultPort } : null;
  }

  const idx = value.lastIndexOf(':');
  if (idx === -1) {
    // host without a port: the dialect's default applies
    if (!/^[a-zA-Z0-9._-]+$/.test(value)) return null;
    return validPort(defaultPort) ? { host: value.toLowerCase(), port: defaultPort } : null;
  }
  const host = value.slice(0, idx).trim();
  const port = Number(value.slice(idx + 1));
  if (!host || !validPort(port)) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(host)) return null;
  return { host: host.toLowerCase(), port };
};

export const validPort = (port: number): boolean =>
  Number.isInteger(port) && port > 0 && port <= 65535;

/** Human readable list formatting used in notices. */
export const plural = (n: number, forms: [string, string, string]): string => {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return forms[0];
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return forms[1];
  return forms[2];
};
