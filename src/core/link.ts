/**
 * Subscription link analysis.
 *
 * The extension must never *assume* what a link points to. This module only
 * classifies the input so the UI can ask for the right host permission and
 * show the right hint. Actual content detection happens after the fetch, in
 * dialects/index.ts.
 */

import { parseProxyUri } from './uri.ts';

export type InputClass =
  | {
      kind: 'subscription';
      url: string;
      insecure: boolean;
      hint: string;
      /** Subscription providers often redirect; we ask for the www twin too. */
      twinOrigin: string | null;
    }
  | { kind: 'server'; url: string; hint: string }
  | { kind: 'invalid'; reason: string };

const SUBSCRIPTION_HINTS = [
  /(^|\/)(sub|subscription|subscribe)(\/|$|[?._-])/i,
  /(^|\/)(clash|v2ray|sing-?box|xray|mihomo)(\/|$|[?._-])/i,
  /(^|\/)(token|link|profile|config)(\/|$|[?._-])/i,
  /\.(ya?ml|json|txt|conf|base64)(\?|$)/i,
];

const MAX_URL_LENGTH = 4096;

/** Try to recognise a proxy URI pasted directly instead of a subscription. */
const tryServerLink = (raw: string): InputClass | null => {
  const outcome = parseProxyUri(raw);
  if (outcome.ok) {
    return {
      kind: 'server',
      url: raw,
      hint: 'Это прямая ссылка на прокси-сервер, а не подписка',
    };
  }
  if (outcome.reason === 'unsupported') {
    return {
      kind: 'invalid',
      reason: `Протокол ${outcome.protocol ?? ''} не поддерживается Chrome: нужен внешний VPN-движок`,
    };
  }
  return null;
};

export const analyzeInput = (raw: string): InputClass => {
  const text = raw.trim();
  if (!text) return { kind: 'invalid', reason: 'Вставьте ссылку на подписку' };
  if (text.length > MAX_URL_LENGTH) {
    return { kind: 'invalid', reason: 'Ссылка слишком длинная (более 4096 символов)' };
  }

  // Direct proxy URI (socks5://, http://user@host:port, ...)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(text) && !/^https?:\/\/[^/]*$/i.test(text)) {
    const direct = tryServerLink(text);
    if (direct) return direct;
  }

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { kind: 'invalid', reason: 'Некорректный URL. Нужен адрес вида https://example.com/sub/TOKEN' };
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { kind: 'invalid', reason: 'Поддерживаются только ссылки http:// и https://' };
  }
  if (url.username || url.password) {
    return {
      kind: 'invalid',
      reason: 'Ссылки с логином/паролем в URL не поддерживаются: секреты нельзя хранить в открытом виде',
    };
  }
  if (!url.hostname) {
    return { kind: 'invalid', reason: 'В ссылке отсутствует домен' };
  }

  const insecure = url.protocol === 'http:';

  // `http://1.2.3.4:8080` / `socks5://...` without a path -> probably an endpoint.
  const pathIsEmpty = url.pathname === '/' || url.pathname === '';
  if (pathIsEmpty && !url.search && url.port && !url.hostname.includes('.')) {
    return { kind: 'server', url: text, hint: 'Похоже на адрес прокси-сервера' };
  }
  if (pathIsEmpty && !url.search && url.port && /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)) {
    return { kind: 'server', url: text, hint: 'Похоже на адрес прокси-сервера' };
  }

  const looksLikeSubscription = SUBSCRIPTION_HINTS.some((re) => re.test(url.pathname + url.search));
  return {
    kind: 'subscription',
    url: text,
    insecure,
    twinOrigin: wwwTwin(url),
    hint: looksLikeSubscription
      ? 'Похоже на ссылку подписки'
      : 'Ссылка будет загружена и проверена как подписка',
  };
};

/**
 * `https://example.com` <-> `https://www.example.com`.
 * Providers redirect between the two constantly; asking for both once avoids a
 * second permission prompt.
 */
const wwwTwin = (url: URL): string | null => {
  const host = url.hostname;
  if (host.startsWith('www.')) {
    return host.length > 4 ? `${url.protocol}//${host.slice(4)}/*` : null;
  }
  if (!host.includes('.') || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) return null;
  return `${url.protocol}//www.${host}/*`;
};

/** Origin pattern for a URL's host, used in permission requests and checks. */
export const originPatternOf = (rawUrl: string): string | null => toOriginPattern(rawUrl);

/** Origin match pattern for chrome.permissions.request(). */
export const toOriginPattern = (rawUrl: string): string | null => {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return `${url.protocol}//${url.hostname}/*`;
  } catch {
    return null;
  }
};
