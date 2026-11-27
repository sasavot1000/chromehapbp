/**
 * Connection-engine logic that can run outside Chrome: config matching,
 * error classification and the pure pieces of the state machine.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseProxyUri } from '../src/core/uri.ts';
import { serverMatchesConfig, schemeLabel } from '../src/core/proxy-config.ts';
import { explainReason } from '../src/background/probe.ts';
import type { StoredServer } from '../src/shared/types.ts';

const server = (line: string): StoredServer => {
  const outcome = parseProxyUri(line);
  if (!outcome.ok) throw new Error(`bad fixture ${line}`);
  return outcome.parsed.server;
};

test('effective config matching requires mode, host, port and scheme', () => {
  const s = server('socks5://1.2.3.4:1080#A');
  const good = { mode: 'fixed_servers', rules: { singleProxy: { host: '1.2.3.4', port: 1080, scheme: 'socks5' } } };
  assert.equal(serverMatchesConfig(s, good), true);

  assert.equal(serverMatchesConfig(s, { ...good, mode: 'direct' }), false);
  assert.equal(
    serverMatchesConfig(s, { mode: 'fixed_servers', rules: { singleProxy: { host: '1.2.3.4', port: 1081, scheme: 'socks5' } } }),
    false,
  );
  assert.equal(
    serverMatchesConfig(s, { mode: 'fixed_servers', rules: { singleProxy: { host: '1.2.3.4', port: 1080, scheme: 'http' } } }),
    false,
  );
  assert.equal(serverMatchesConfig(s, null), false);
});

test('scheme labels mirror the subscription transport', () => {
  assert.equal(schemeLabel(server('http://h:80')), 'HTTP');
  assert.equal(schemeLabel(server('https://h:443')), 'HTTPS');
  assert.equal(schemeLabel(server('socks5://h:1080')), 'SOCKS5');
  assert.equal(schemeLabel(server('socks4://h:1080')), 'SOCKS4');
});

test('probe reasons become actionable messages, not raw errors', () => {
  assert.match(explainReason('timeout'), /не ответил/);
  assert.match(explainReason('auth_required'), /авторизац/);
  assert.match(explainReason('http_502'), /502/);
  assert.match(explainReason(null), /сетевая/);
});
