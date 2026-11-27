/**
 * Import pipeline: text/URL -> validated server list -> settings.
 *
 * The import is deliberately conservative: if no server Chrome can use is
 * found, the previous server list is kept intact and a precise error is shown.
 */

import type { ImportMeta, ImportResult, ProxyServer, Settings, StoredServer, SubscriptionFilter } from '../shared/types.ts';
import { applyFilters } from '../core/filters.ts';
import { detectAndParse } from '../core/dialects/index.ts';
import { plural, sha256Hex, utf8ToBase64Url } from '../shared/util.ts';
import { fetchSubscription } from './fetch-subscription.ts';

const MAX_SERVERS = 500;

export interface ImportOutcome {
  result: ImportResult;
  /** Settings to persist when result.ok is true. */
  nextSettings: Settings | null;
  /** Service-worker-only copy that keeps proxy credentials. */
  internalServers: StoredServer[];
}

const fail = (
  message: string,
  code: ImportResult['error'] extends infer E ? (E extends { code: infer C } ? C : never) : never,
  warnings: string[] = [],
): ImportOutcome => ({
  result: {
    ok: false,
    servers: [],
    selectedServerId: null,
    meta: null,
    skipped: { total: 0, unsupported: 0, duplicates: 0 },
    warnings,
    error: { code, message },
  },
  nextSettings: null,
  internalServers: [],
});

/** Turn a payload into an import outcome (used by both URL and file imports). */
export const importFromText = async (
  text: string,
  settings: Settings,
  filters: SubscriptionFilter[],
  label: { origin: string; tokenHint: string; fingerprint: string },
): Promise<ImportOutcome> => {
  const detection = detectAndParse(text);

  if (detection.result.servers.length === 0 && detection.result.unsupported.count === 0) {
    return fail(
      detection.dialect === 'unknown'
        ? 'Формат подписки не распознан. Поддерживаются: URI-список (base64 или plain), Clash/mihomo YAML, JSON.'
        : 'В подписке не найдено ни одного сервера.',
      'unsupported_payload',
    );
  }

  const filtered = applyFilters(detection.result.servers, filters);
  const servers: StoredServer[] = filtered.servers.slice(0, MAX_SERVERS);
  const warnings: string[] = [];

  if (detection.result.unsupported.count > 0) {
    const example = detection.result.unsupported.reasons.slice(0, 3).join(', ');
    warnings.push(
      `${detection.result.unsupported.count} ${plural(detection.result.unsupported.count, ['конфигурация', 'конфигурации', 'конфигураций'])} ` +
        `не поддерживаются Chrome без внешнего движка (${example}).`,
    );
  }
  if (filtered.dropped > 0) {
    warnings.push(
      `Фильтр исключил ${filtered.dropped} ${plural(filtered.dropped, ['сервер', 'сервера', 'серверов'])}.`,
    );
  }
  if (detection.result.servers.length > MAX_SERVERS) {
    warnings.push(`Показаны первые ${MAX_SERVERS} серверов из подписки.`);
  }

  if (servers.length === 0) {
    return fail(
      detection.result.servers.length > 0
        ? 'Фильтр исключил все серверы. Измените include/exclude и повторите импорт.'
        : 'В подписке нет серверов, совместимых с Chrome (нужны HTTP/HTTPS/SOCKS4/SOCKS5).',
      'no_supported_servers',
      warnings,
    );
  }

  const meta: ImportMeta = {
    origin: label.origin.slice(0, 200),
    tokenHint: label.tokenHint.slice(0, 8),
    fingerprint: label.fingerprint.slice(0, 32),
    serverCount: servers.length,
    unsupportedCount: detection.result.unsupported.count,
    dialect: detection.dialect,
    importedAt: Date.now(),
    title: detection.result.title?.slice(0, 120) ?? null,
  };

  const keepSelection =
    settings.selectedServerId && servers.some((s) => s.id === settings.selectedServerId)
      ? settings.selectedServerId
      : (servers[0]?.id ?? null);

  return {
    internalServers: servers,
    result: {
      ok: true,
      servers: servers.map((s) => ({ ...s, auth: null })) as ProxyServer[],
      selectedServerId: keepSelection,
      meta,
      skipped: {
        total: detection.result.servers.length + detection.result.unsupported.count + detection.result.ignored,
        unsupported: detection.result.unsupported.count,
        duplicates: detection.result.ignored,
      },
      warnings,
      error: null,
    },
    nextSettings: {
      ...settings,
      selectedServerId: keepSelection,
      // Importing a new list while connected would silently switch routes.
      desiredConnected: settings.desiredConnected && servers.length > 0,
    },
  };
};

export const importFromUrl = async (
  url: string,
  settings: Settings,
  filters: SubscriptionFilter[],
): Promise<ImportOutcome> => {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return fail('Некорректный URL', 'bad_link');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return fail('Поддерживаются только ссылки http:// и https://', 'bad_link');
  }

  const fetched = await fetchSubscription(url);
  if (!fetched.ok) {
    return fail(fetched.message, fetched.code);
  }

  const path = parsed.pathname;
  const tokenSegment = path.split('/').filter(Boolean).pop() ?? '';
  const tokenHint = tokenSegment.slice(0, 4);
  const fingerprint = (await sha256Hex(parsed.toString())).slice(0, 12);

  const outcome = await importFromText(fetched.text, settings, filters, {
    origin: `${parsed.protocol}//${parsed.host}`,
    tokenHint,
    fingerprint,
  });

  if (outcome.result.ok && outcome.nextSettings) {
    outcome.nextSettings.subscriptionList = [
      ...filters.slice(0, 19),
      { include: '', exclude: '' },
    ];
  }
  return outcome;
};

/**
 * Encode a subscription for the UI convenience "download" button — a local
 * export, never uploaded anywhere.
 */
export const encodeExport = (servers: ProxyServer[]): string =>
  utf8ToBase64Url(servers.map((s) => `${s.scheme}://${s.host}:${s.port}#${encodeURIComponent(s.name)}`).join('\n'));
