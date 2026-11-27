/**
 * Proxy credential handling.
 *
 * Chrome's onAuthRequired fires asynchronously; the answer must be available
 * without a storage round-trip, so the active credentials are cached in RAM and
 * re-hydrated after each worker wake-up.
 *
 * Two guardrails:
 *  1. only proxy challenges (details.isProxy) are answered;
 *  2. when Chrome tells us which proxy asked (details.challenger), it must be
 *     the endpoint we are connected to — otherwise we stay silent and Chrome
 *     shows its own dialog, so credentials can't be fed to an unrelated proxy.
 *
 * SOCKS5 auth is not supported by Chrome's proxy stack; such servers are
 * flagged `unsupportedAuth` and never reach this module.
 */

import type { ProxyAuth, StoredServer } from '../shared/types.ts';

export interface AuthDetails {
  isProxy?: boolean;
  url?: string;
  challenger?: { host?: string; port?: number };
}

let active: ProxyAuth | null = null;
let activeEndpoint: string | null = null;

export const setActiveCredentials = (auth: ProxyAuth | null, server?: StoredServer | null): void => {
  active = auth && auth.user.length > 0 ? { user: auth.user, pass: auth.pass } : null;
  activeEndpoint = server ? `${server.host}:${server.port}`.toLowerCase() : null;
};

export const getActiveCredentials = (): ProxyAuth | null => active;

export interface AuthAnswer {
  authCredentials: { username: string; password: string };
}

/**
 * Returns the credentials to send, or null to let Chrome show its dialog.
 * Called from the asyncBlocking listener, so it must stay synchronous.
 */
export const answerAuthChallenge = (details: AuthDetails): AuthAnswer | null => {
  if (!details.isProxy || !active) return null;

  const challenger = details.challenger;
  if (challenger?.host) {
    const endpoint = `${challenger.host}:${challenger.port ?? ''}`.toLowerCase();
    const expected = activeEndpoint;
    if (expected && endpoint !== expected) return null;
  }

  return { authCredentials: { username: active.user, password: active.pass } };
};

/** Cheap, synchronous endpoint description used in diagnostics. */
export const describeActiveEndpoint = (): string | null => activeEndpoint;
