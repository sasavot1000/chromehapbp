/**
 * Network probes.
 *
 * Two endpoints only, both chosen to be as inert as possible:
 *
 *   https://www.gstatic.com/generate_204  (mandatory)
 *     Returns HTTP 204 with an empty body. No cookies, no query, no payload.
 *     Any site you visit sees an IP address; this is no different.
 *     Used as proof that a request can complete while a proxy is in force.
 *
 *   https://api.ipify.org?format=json      (opt-in, can be disabled)
 *     Returns the public egress IP. Lets us show "you exit via X" and compare
 *     against the direct IP, which is the strongest local proof that traffic
 *     really moved to the proxy.
 *
 * No headers, no identifiers, no subscription data are ever sent to either
 * endpoint. Both URLs are constant and easy to audit.
 */

export const PROBE_URL = 'https://www.gstatic.com/generate_204';
export const IP_ECHO_URL = 'https://api.ipify.org?format=json';

export interface ProbeResult {
  ok: boolean;
  status: number | null;
  /** Stable, human readable reason; never contains secrets. */
  reason: string | null;
  ms: number;
}

const classify = (error: unknown): string => {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const message = raw.toLowerCase();
  if (message.includes('abort') || message.includes('timeout')) return 'timeout';
  if (message.includes('proxy') && message.includes('auth')) return 'auth_required';
  if (message.includes('tunnel')) return 'tunnel_failed';
  if (message.includes('proxy')) return 'proxy_unreachable';
  if (message.includes('name_not_resolved') || message.includes('dns')) return 'dns_failed';
  if (message.includes('cert') || message.includes('ssl') || message.includes('tls')) return 'tls_failed';
  if (message.includes('failed to fetch')) return 'network_error';
  return 'network_error';
};

export const probeFetch = async (url: string, timeoutMs: number): Promise<ProbeResult> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1_000, timeoutMs));
  const started = performance.now();
  try {
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'follow',
      signal: controller.signal,
      // No custom headers: keep the request as generic as possible.
    });
    const ms = Math.round(performance.now() - started);
    // Drain a tiny body so the connection is released cleanly.
    await response.arrayBuffer().catch(() => undefined);
    if (response.status === 407) {
      return { ok: false, status: 407, reason: 'auth_required', ms };
    }
    return { ok: response.ok, status: response.status, reason: response.ok ? null : `http_${response.status}`, ms };
  } catch (error) {
    const ms = Math.round(performance.now() - started);
    return { ok: false, status: null, reason: classify(error), ms };
  } finally {
    clearTimeout(timer);
  }
};

export interface IpProbeResult {
  ok: boolean;
  ip: string | null;
  reason: string | null;
}

export const probeEgressIp = async (timeoutMs: number): Promise<IpProbeResult> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1_000, timeoutMs));
  try {
    const response = await fetch(IP_ECHO_URL, {
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return { ok: false, ip: null, reason: `http_${response.status}` };
    const text = await response.text();
    if (text.length > 512) return { ok: false, ip: null, reason: 'bad_response' };
    const parsed: unknown = JSON.parse(text);
    const ip =
      typeof parsed === 'object' && parsed !== null && typeof (parsed as { ip?: unknown }).ip === 'string'
        ? (parsed as { ip: string }).ip
        : null;
    if (!ip || !/^[0-9a-fA-F:.]{3,64}$/.test(ip)) return { ok: false, ip: null, reason: 'bad_response' };
    return { ok: true, ip, reason: null };
  } catch (error) {
    return { ok: false, ip: null, reason: classify(error) };
  } finally {
    clearTimeout(timer);
  }
};

/** Russian explanation for probe reasons, shown in the popup. */
export const explainReason = (reason: string | null): string => {
  switch (reason) {
    case 'timeout':
      return 'сервер не ответил за отведённое время';
    case 'auth_required':
      return 'прокси требует авторизацию';
    case 'tunnel_failed':
      return 'прокси не установил туннель до сайта';
    case 'proxy_unreachable':
      return 'прокси недоступен';
    case 'dns_failed':
      return 'прокси не смог разрешить имя';
    case 'tls_failed':
      return 'ошибка TLS на стороне прокси';
    default:
      if (reason && reason.startsWith('http_')) return `прокси ответил ${reason.slice(5)}`;
      return 'сетевая ошибка';
  }
};
