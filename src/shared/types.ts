/**
 * Shared type definitions for the whole extension.
 *
 * The popup and the service worker exchange only these shapes over
 * chrome.runtime messages. Nothing here depends on the DOM.
 *
 * Credential separation:
 *   ProxyServer  — public: endpoints only, safe to render and to send to the popup.
 *   StoredServer — service-worker only: same + optional proxy username/password.
 * Proxy passwords never leave the service worker and are never rendered.
 */

/** Proxy schemes Chrome's `chrome.proxy` API can actually use. */
export type ProxyScheme = 'http' | 'https' | 'socks4' | 'socks5' | 'quic';

/** Transport a server entry was parsed from. Used for UI labels. */
export type ServerSource = 'http' | 'https' | 'socks5' | 'socks4' | 'hy2' | 'tuic';

/** Result of validating a pasted URL. */
export type LinkKind = 'subscription' | 'server';

export interface ProxyAuth {
  user: string;
  pass: string;
}

/** A single proxy endpoint, ready to hand to chrome.proxy. */
export interface ProxyServer {
  /** Stable id: hash of scheme/host/port/name. */
  id: string;
  /** Human readable name from the subscription (`#Name`) or generated. */
  name: string;
  /** Optional group/category. */
  group: string | null;
  scheme: ProxyScheme;
  host: string;
  port: number;
  source: ServerSource;
  /** True if the source line carried credentials (they are never exposed). */
  hasInlineAuth: boolean;
  /** True if Chrome cannot authenticate to this proxy (SOCKS credentials). */
  unsupportedAuth: boolean;
  /** Optional hint from the subscription, shown in UI. */
  note?: string;
}

/** Internal server record: adds credentials, never sent to the popup. */
export interface StoredServer extends ProxyServer {
  auth: ProxyAuth | null;
}

/** User preferences (no servers, no credentials). */
export interface Settings {
  schemaVersion: 1;
  subscriptionList: SubscriptionFilter[];
  selectedServerId: string | null;
  /** True when the user wants the proxy online (survives restarts). */
  desiredConnected: boolean;
  bypassList: string[];
  connectTimeoutMs: number;
  probeTimeoutMs: number;
  /** Reserved: Chrome's private-network proxy access flag. */
  allowPrivateNetworkAccess: boolean;
  /** External egress-IP check, can be turned off in the UI. */
  externalProbe: boolean;
  /** Keep proxy credentials in local storage (needed for auth proxies). */
  rememberProxyAuth: boolean;
  theme: 'dark';
}

export interface SubscriptionFilter {
  include: string;
  exclude: string;
  /** Origin of the subscription this filter belongs to (never the full URL). */
  origin?: string;
}

export interface ImportMeta {
  /** Origin only, e.g. "https://sub.example.com". Never the full URL. */
  origin: string;
  /** First 4 chars of the token, for "is this the same link" display. */
  tokenHint: string;
  /** sha-256 (hex, 12 chars) of the full URL — never the URL itself. */
  fingerprint: string;
  serverCount: number;
  unsupportedCount: number;
  dialect: string;
  importedAt: number;
  title: string | null;
}

export type Phase = 'disconnected' | 'connecting' | 'connected' | 'error';

export type CheckStepName = 'capability' | 'apply' | 'settings' | 'probe' | 'external';

export interface CheckStep {
  name: CheckStepName;
  ok: boolean;
  detail?: string;
}

export interface ConnectionState {
  phase: Phase;
  serverId: string | null;
  steps: CheckStep[];
  levelOfControl: string | null;
  connectedAt: number | null;
  publicIp: string | null;
  error: { code: ErrorCode; message: string } | null;
}

export type ErrorCode =
  | 'no_server'
  | 'permission_denied'
  | 'proxy_unavailable'
  | 'proxy_not_applied'
  | 'probe_failed'
  | 'timeout'
  | 'bad_link'
  | 'fetch_failed'
  | 'fetch_timeout'
  | 'fetch_too_large'
  | 'permission_required'
  | 'unsupported_payload'
  | 'no_supported_servers'
  | 'unsupported_auth'
  | 'storage'
  | 'unknown';

export interface Notice {
  id: number;
  kind: 'success' | 'info' | 'warn' | 'error';
  title: string;
  text?: string;
}

export interface AppState {
  settings: Settings;
  servers: ProxyServer[];
  importMeta: ImportMeta | null;
  connection: ConnectionState;
  notices: Notice[];
  permissions: PermissionInfo;
  env: { version: string; hasProxyApi: boolean; authSupported: boolean };
}

export interface ImportResult {
  ok: boolean;
  servers: ProxyServer[];
  selectedServerId: string | null;
  meta: ImportMeta | null;
  skipped: { total: number; unsupported: number; duplicates: number };
  warnings: string[];
  error: { code: ErrorCode; message: string; origin?: string } | null;
}

/** Status of the optional host access granted for subscription imports. */
export interface PermissionInfo {
  /** True when every stored subscription origin is currently granted. */
  allGranted: boolean;
  granted: number;
  total: number;
}

export type BgRequest =
  | { type: 'get_state' }
  | { type: 'import_subscription'; url: string }
  | { type: 'connect' }
  | { type: 'disconnect' }
  | { type: 'recheck' }
  | { type: 'select_server'; serverId: string }
  | { type: 'clear_subscription' }
  | { type: 'update_settings'; patch: Partial<Settings> }
  | { type: 'dismiss_notices' }
  | { type: 'probe_host'; url: string }
  | { type: 'grant_origins'; origins: string[] }
  | { type: 'open_options' };

export type BgResponse =
  | { type: 'state'; state: AppState }
  | { type: 'import'; result: ImportResult }
  | { type: 'permission'; granted: boolean; hosted: boolean }
  | { type: 'error'; message: string };

/* ------------------------------ dialects ------------------------------ */

export interface DialectParseResult {
  servers: StoredServer[];
  unsupported: { count: number; reasons: string[] };
  ignored: number;
  seenProtocols: string[];
  title?: string | null;
}

export interface DialectAdapter {
  /** Internal dialect contract — may carry proxy credentials, so its output
   * must be projected with toPublicServer() before leaving the worker. */
  id: string;
  label: string;
  matches(text: string): boolean;
  parse(text: string): DialectParseResult;
}
