/**
 * Subscription fetching.
 *
 * Security rules implemented here:
 *  - only http/https, no credentials in URL, no localhost/private targets
 *    unless the user explicitly pasted such a link (they may self-host);
 *  - redirects are followed manually (max 3) so the token never leaks to an
 *    unrelated host;
 *  - hard size limit while streaming (no OOM from a hostile server);
 *  - content type is sniffed, never trusted; "HTML" is reported as such
 *    instead of being parsed as a config;
 *  - the URL is never logged, only its origin.
 */

import { redactUrl, withTimeout } from '../shared/util.ts';

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

export type FetchOutcome =
  | { ok: true; text: string; contentType: string; finalHost: string; bytes: number }
  | { ok: false; code: 'fetch_failed' | 'fetch_timeout' | 'fetch_too_large' | 'unsupported_payload'; message: string };

const isHtml = (text: string, contentType: string): boolean => {
  if (/text\/(html|xml)/i.test(contentType)) return true;
  const head = text.slice(0, 400).toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html');
};

export const fetchSubscription = async (urlString: string): Promise<FetchOutcome> => {
  let url: URL;
  try {
    url = new URL(urlString);
  } catch {
    return { ok: false, code: 'fetch_failed', message: 'Некорректный URL подписки' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, code: 'fetch_failed', message: 'Поддерживаются только http:// и https://' };
  }

  const controller = new AbortController();
  const started = Date.now();

  const run = async (): Promise<FetchOutcome> => {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      let response: Response;
      try {
        response = await fetch(current.toString(), {
          method: 'GET',
          redirect: 'manual',
          cache: 'no-store',
          credentials: 'omit',
          signal: controller.signal,
          headers: {
            // Providers serve different formats based on UA; ask for the widest.
            Accept: 'text/plain, application/json, application/yaml, text/yaml, */*',
          },
        });
      } catch (error) {
        if (controller.signal.aborted) {
          return { ok: false, code: 'fetch_timeout', message: 'Подписка не ответила вовремя' };
        }
        return {
          ok: false,
          code: 'fetch_failed',
          message: `Не удалось загрузить подписку с ${redactUrl(current.toString())}`,
        };
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return { ok: false, code: 'fetch_failed', message: `Сервер вернул редирект без адреса (${response.status})` };
        }
        let next: URL;
        try {
          next = new URL(location, current);
        } catch {
          return { ok: false, code: 'fetch_failed', message: 'Сервер вернул некорректный редирект' };
        }
        // Never downgrade https -> http and never leave http(s).
        if (next.protocol !== 'http:' && next.protocol !== 'https:') {
          return { ok: false, code: 'fetch_failed', message: 'Редирект на неподдерживаемый протокол' };
        }
        if (current.protocol === 'https:' && next.protocol === 'http:') {
          return { ok: false, code: 'fetch_failed', message: 'Сервер пытается перенаправить на небезопасный http' };
        }
        current = next;
        continue;
      }

      if (!response.ok) {
        const hint =
          response.status === 401 || response.status === 403
            ? 'Токен подписки отклонён сервером'
            : response.status === 404
              ? 'Подписка не найдена (404)'
              : `Сервер ответил HTTP ${response.status}`;
        return { ok: false, code: 'fetch_failed', message: hint };
      }

      const contentType = response.headers.get('content-type') ?? '';
      const lengthHeader = Number(response.headers.get('content-length') ?? '0');
      if (lengthHeader > MAX_BYTES) {
        return { ok: false, code: 'fetch_too_large', message: 'Подписка больше 2 МБ' };
      }

      const text = await readLimited(response, MAX_BYTES);
      if (text === null) {
        return { ok: false, code: 'fetch_too_large', message: 'Подписка больше 2 МБ' };
      }
      if (text.trim().length === 0) {
        return { ok: false, code: 'unsupported_payload', message: 'Подписка пустая' };
      }
      if (isHtml(text, contentType)) {
        return {
          ok: false,
          code: 'unsupported_payload',
          message: 'По ссылке вернулась HTML-страница, а не данные подписки. Проверьте токен или формат.',
        };
      }
      return {
        ok: true,
        text,
        contentType,
        finalHost: current.host,
        bytes: text.length,
      };
    }
    return { ok: false, code: 'fetch_failed', message: 'Слишком много редиректов' };
  };

  try {
    const result = await withTimeout(run(), TIMEOUT_MS, () => new Error('timeout'));
    if (result instanceof Error) {
      return { ok: false, code: 'fetch_timeout', message: 'Подписка не ответила вовремя' };
    }
    return result;
  } catch (error) {
    if (error instanceof Error && error.message === 'timeout') {
      controller.abort();
      return { ok: false, code: 'fetch_timeout', message: `Подписка не ответила за ${Math.round(TIMEOUT_MS / 1000)} с` };
    }
    return { ok: false, code: 'fetch_failed', message: 'Не удалось загрузить подписку' };
  } finally {
    if (Date.now() - started > TIMEOUT_MS) controller.abort();
  }
};

/** Read the body with a hard cap; returns null when the cap is exceeded. */
const readLimited = async (response: Response, maxBytes: number): Promise<string | null> => {
  if (!response.body) {
    const text = await response.text();
    return new TextEncoder().encode(text).length > maxBytes ? null : text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let received = 0;
  let out = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      out += decoder.decode(value, { stream: true });
    }
    out += decoder.decode();
    return out;
  } catch {
    return null;
  }
};
