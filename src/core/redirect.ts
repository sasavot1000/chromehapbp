/**
 * Redirect policy for subscription fetching.
 *
 * A subscription URL contains a token. Following a redirect blindly means
 * handing that token to a host the user never granted — and, in MV3, the
 * fetch would fail anyway because host permissions are per-origin.
 *
 * Policy (pure, unit tested):
 *   - same host: follow, https -> http downgrade is refused;
 *   - different host: stop and ask the user to grant that host, then retry.
 */

export type RedirectDecision =
  | { action: 'follow'; url: URL }
  | { action: 'needs-permission'; pattern: string; host: string }
  | { action: 'blocked'; reason: string };

export const decideRedirect = (current: URL, location: string): RedirectDecision => {
  let next: URL;
  try {
    next = new URL(location, current);
  } catch {
    return { action: 'blocked', reason: 'Сервер вернул некорректный адрес редиректа' };
  }

  if (next.protocol !== 'http:' && next.protocol !== 'https:') {
    return { action: 'blocked', reason: 'Редирект на неподдерживаемый протокол' };
  }
  if (current.protocol === 'https:' && next.protocol === 'http:') {
    return { action: 'blocked', reason: 'Сервер пытается перенаправить на небезопасный http' };
  }

  const sameHost = next.hostname.toLowerCase() === current.hostname.toLowerCase();
  if (sameHost) return { action: 'follow', url: next };

  return {
    action: 'needs-permission',
    pattern: `${next.protocol}//${next.hostname}/*`,
    host: next.hostname,
  };
};

/** Number of redirect hops we are willing to make in total. */
export const MAX_REDIRECTS = 3;
