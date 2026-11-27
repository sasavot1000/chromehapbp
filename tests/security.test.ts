/**
 * Security-relevant behaviour: link validation, settings boundaries, filter
 * semantics, and the proxy config mapping (no credentials in chrome.proxy).
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeInput, toOriginPattern } from '../src/core/link.ts';
import { DEFAULT_SETTINGS, normalizeSettings, toPublicServer } from '../src/core/settings.ts';
import { applyFilters } from '../src/core/filters.ts';
import { buildProxyConfig } from '../src/core/proxy-config.ts';
import { parseProxyUri } from '../src/core/uri.ts';
import { redactUrl } from '../src/shared/util.ts';
import type { StoredServer } from '../src/shared/types.ts';

test('accepts https subscription links and flags plain http', () => {
  const https = analyzeInput('https://sub.example.com/api/v1/client/subscribe?token=abc');
  assert.equal(https.kind, 'subscription');
  if (https.kind === 'subscription') assert.equal(https.insecure, false);

  const http = analyzeInput('http://sub.example.com/sub/TOKEN');
  assert.equal(http.kind, 'subscription');
  if (http.kind === 'subscription') assert.equal(http.insecure, true);
});

test('rejects credentials embedded in a subscription URL', () => {
  const result = analyzeInput('https://user:pass@sub.example.com/sub');
  assert.equal(result.kind, 'invalid');
});

test('rejects non-http schemes and garbage', () => {
  assert.equal(analyzeInput('ftp://example.com/sub').kind, 'invalid');
  assert.equal(analyzeInput('javascript:alert(1)').kind, 'invalid');
  assert.equal(analyzeInput('chrome://extensions').kind, 'invalid');
  assert.equal(analyzeInput('   ').kind, 'invalid');
  assert.equal(analyzeInput(`https://a.com/${'x'.repeat(5000)}`).kind, 'invalid');
});

test('detects a directly pasted proxy URI', () => {
  const direct = analyzeInput('socks5://1.2.3.4:1080#Home');
  assert.equal(direct.kind, 'server');
  const unsupported = analyzeInput('hysteria2://auth@example.com:443');
  assert.equal(unsupported.kind, 'invalid');
});

test('origin patterns are host scoped, never <all_urls>', () => {
  assert.equal(toOriginPattern('https://sub.example.com:8443/a/b?c=d'), 'https://sub.example.com/*');
  assert.equal(toOriginPattern('http://example.org/sub'), 'http://example.org/*');
  assert.equal(toOriginPattern('ftp://example.org'), null);
  assert.equal(toOriginPattern('nonsense'), null);
});

test('settings normalisation drops injected or malformed data', () => {
  const hostile = {
    schemaVersion: 999,
    bypassList: ['ok', 'bad\nheader', 42, '', '*.corp.example'],
    connectTimeoutMs: 10_000_000,
    probeTimeoutMs: -5,
    selectedServerId: 'x'.repeat(500),
    desiredConnected: 'yes',
    extra: { evil: true },
    theme: 'light',
  };
  const settings = normalizeSettings(hostile);
  assert.equal(settings.schemaVersion, 1);
  assert.deepEqual(settings.bypassList, ['ok', '42', '*.corp.example']);
  assert.equal(settings.connectTimeoutMs, 45_000);
  assert.equal(settings.probeTimeoutMs, 2_000);
  assert.equal(settings.desiredConnected, false);
  assert.equal(settings.theme, 'dark');
  assert.equal(settings.selectedServerId?.length, 64);
});

test('public projection strips credentials', () => {
  const outcome = parseProxyUri('http://user:secret@proxy.example.com:8080#P');
  assert.ok(outcome.ok);
  if (!outcome.ok) return;
  const publicServer = toPublicServer(outcome.parsed.server);
  assert.equal(publicServer.auth, null);
  assert.equal(publicServer.hasInlineAuth, true);
  assert.equal(JSON.stringify(publicServer).includes('secret'), false);
});

test('proxy config never carries credentials', () => {
  const outcome = parseProxyUri('https://user:secret@proxy.example.com:8443');
  assert.ok(outcome.ok);
  if (!outcome.ok) return;
  const config = buildProxyConfig(outcome.parsed.server, DEFAULT_SETTINGS);
  assert.equal(config.mode, 'fixed_servers');
  assert.deepEqual(config.rules?.singleProxy, {
    scheme: 'https',
    host: 'proxy.example.com',
    port: 8443,
  });
  assert.equal(JSON.stringify(config).includes('secret'), false);
  assert.ok(config.rules?.bypassList.includes('localhost'));
});

test('include/exclude filters are substring based and predictable', () => {
  const servers = [
    parseProxyUri('socks5://1.1.1.1:1080#🇳🇱 NL Amsterdam'),
    parseProxyUri('socks5://2.2.2.2:1080#🇩🇪 DE Frankfurt'),
    parseProxyUri('socks5://3.3.3.3:1080#🇺🇸 US Ashburn'),
  ]
    .filter((o) => o.ok)
    .map((o) => (o as { parsed: { server: StoredServer } }).parsed.server);

  const included = applyFilters(servers, [{ include: 'nl de', exclude: '' }]);
  assert.equal(included.servers.length, 2);

  const excluded = applyFilters(servers, [{ include: '', exclude: 'us' }]);
  assert.equal(excluded.servers.length, 2);

  const none = applyFilters(servers, [{ include: 'mars', exclude: '' }]);
  assert.equal(none.servers.length, 0);

  const noFilters = applyFilters(servers, []);
  assert.equal(noFilters.servers.length, 3);
});

test('redactUrl never leaks path, query or credentials', () => {
  const redacted = redactUrl('https://user:token@sub.example.com/secret/path?token=abc');
  assert.equal(redacted, 'https://sub.example.com');
  assert.equal(redactUrl('not a url'), 'invalid-url');
});
