import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dedupeServers, parseProxyUri, sanitizeName } from '../src/core/uri.ts';

const ok = (line: string) => {
  const outcome = parseProxyUri(line);
  assert.equal(outcome.ok, true, `expected parse ok for ${line}`);
  if (!outcome.ok) throw new Error('unreachable');
  return outcome.parsed.server;
};

test('parses a plain socks5 line with an emoji name', () => {
  const server = ok('socks5://1.2.3.4:1080#🇳🇱 NL · AMS-1');
  assert.equal(server.scheme, 'socks5');
  assert.equal(server.host, '1.2.3.4');
  assert.equal(server.port, 1080);
  assert.equal(server.name, '🇳🇱 NL · AMS-1');
  assert.equal(server.group, '🇳🇱 NL');
  assert.equal(server.hasInlineAuth, false);
});

test('captures http proxy credentials for the auth listener', () => {
  const server = ok('http://alice:s3cret@proxy.example.com:8080#Work');
  assert.equal(server.scheme, 'http');
  assert.deepEqual(server.auth, { user: 'alice', pass: 's3cret' });
  assert.equal(server.hasInlineAuth, true);
  assert.equal(server.unsupportedAuth, false);
});

test('handles a password containing @ and a trailing slash', () => {
  const server = ok('https://user:p@ss@proxy.example.com:443/');
  assert.deepEqual(server.auth, { user: 'user', pass: 'p@ss' });
  assert.equal(server.scheme, 'https');
});

test('flags socks credentials as unsupported instead of pretending', () => {
  const server = ok('socks5://user:pass@1.2.3.4:1080');
  assert.equal(server.auth, null);
  assert.equal(server.unsupportedAuth, true);
  assert.equal(server.hasInlineAuth, true);
});

test('decodes base64 userinfo used by some Xray links', () => {
  const b64 = Buffer.from('bob:hunter2').toString('base64');
  const server = ok(`http://${b64}@10.0.0.1:3128`);
  assert.deepEqual(server.auth, { user: 'bob', pass: 'hunter2' });
});

test('supports bracketed IPv6 and default ports', () => {
  const server = ok('socks5://[2001:db8::1]:9050#v6');
  assert.equal(server.host, '2001:db8::1');
  assert.equal(server.port, 9050);

  const withDefault = ok('socks4://10.1.1.1');
  assert.equal(withDefault.port, 1080);
});

test('rejects bad addresses and unknown schemes', () => {
  assert.equal(parseProxyUri('socks5://example.com:#x').ok, false);
  assert.equal(parseProxyUri('socks5://:1080').ok, false);
  assert.equal(parseProxyUri('socks5://host:99999').ok, false);
  assert.equal(parseProxyUri('nonsense://host:1').ok, false);
  assert.equal(parseProxyUri('plain text').ok, false);
});

test('recognises VPN protocols Chrome cannot run', () => {
  const outcome = parseProxyUri('hysteria2://auth@example.com:443/?sni=example.com#HY2');
  assert.equal(outcome.ok, false);
  if (!outcome.ok) {
    assert.equal(outcome.reason, 'unsupported');
    assert.equal(outcome.protocol, 'hysteria2');
  }
  assert.equal(parseProxyUri('vless://uuid@example.com:443').ok, false);
  assert.equal(parseProxyUri('vmess://eyJhZGQiOiIxLjIifQ==').ok, false);
});

test('keeps query params out of the authority', () => {
  const server = ok('https://proxy.example.com:8443/?sni=edge.example.com#Edge');
  assert.equal(server.host, 'proxy.example.com');
  assert.equal(server.port, 8443);
  assert.match(server.note ?? '', /SNI edge\.example\.com/);
});

test('sanitizes hostile display names', () => {
  const server = ok(`socks5://1.1.1.1:1080#${'%00'.repeat(40)}evil`);
  assert.ok(server.name.length <= 80);
  assert.doesNotMatch(server.name, /[\u0000-\u001f]/);
  assert.equal(sanitizeName('   ', 'fallback'), 'fallback');
});

test('ids are stable for identical lines and differ across endpoints', () => {
  const a = ok('socks5://1.2.3.4:1080#A');
  const b = ok('socks5://1.2.3.4:1080#A');
  const c = ok('socks5://1.2.3.4:1081#A');
  assert.equal(a.id, b.id);
  assert.notEqual(a.id, c.id);
});

test('dedupe keeps the first server per endpoint', () => {
  const servers = [ok('socks5://1.2.3.4:1080#First'), ok('socks5://1.2.3.4:1080#Second'), ok('http://9.9.9.9:80')];
  const unique = dedupeServers(servers);
  assert.equal(unique.length, 2);
  assert.equal(unique[0]?.name, 'First');
});
