import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectAndParse } from '../src/core/dialects/index.ts';
import { parseLinesSubscription } from '../src/core/dialects/lines.ts';
import { parseClashSubscription } from '../src/core/dialects/clash.ts';
import { parseJsonSubscription } from '../src/core/dialects/json.ts';
import { utf8ToBase64Url } from '../src/shared/util.ts';

const LINES = [
  'socks5://1.2.3.4:1080#🇳🇱 NL · AMS',
  'http://user:pass@proxy.example.com:8080#DE',
  'vless://uuid@example.com:443#Unsupported',
  'hysteria2://auth@example.com:443#HY2',
  '# a comment',
  '',
  'garbage line',
].join('\n');

test('plain line list: parses supported, counts unsupported, ignores garbage', () => {
  const result = parseLinesSubscription(LINES);
  assert.equal(result.servers.length, 2);
  assert.equal(result.unsupported.count, 2);
  assert.equal(result.ignored, 1);
  assert.deepEqual(result.seenProtocols.sort(), ['hysteria2', 'vless']);
});

test('base64 payload is decoded transparently', () => {
  const encoded = utf8ToBase64Url(LINES);
  const detected = detectAndParse(encoded);
  assert.equal(detected.dialect, 'lines');
  assert.equal(detected.result.servers.length, 2);
});

test('standard base64 with padding also decodes', () => {
  const encoded = Buffer.from(LINES, 'utf8').toString('base64');
  const result = parseLinesSubscription(encoded);
  assert.equal(result.servers.length, 2);
});

test('clash yaml: block mapping with comments and quoted names', () => {
  const yaml = `# provider config
mixed-port: 7890
proxies:
  - name: "🇳🇱 NL · AMS-1"
    type: socks5
    server: 1.2.3.4
    port: 1080
    username: alice
    password: secret
  - name: "🇩🇪 DE"
    type: http
    server: proxy.example.com
    port: 8080
    username: bob
    password: "p#ss,word"
  - {name: "US flow", type: http, server: 5.6.7.8, port: 3128}
  - name: "TR vmess"
    type: vmess
    server: v.example.com
    port: 443
proxy-groups:
  - name: auto
    type: url-test
`;
  const result = parseClashSubscription(yaml);
  assert.ok(result);
  assert.equal(result.servers.length, 3);
  assert.equal(result.unsupported.count, 1);
  const de = result.servers.find((s) => s.name.includes('DE'));
  assert.deepEqual(de?.auth, { user: 'bob', pass: 'p#ss,word' });
});

test('clash yaml: flow-style whole list and IPv6 endpoints', () => {
  const yaml = `proxies: [{name: A, type: socks5, server: "2001:db8::2", port: 1080}]
`;
  const result = parseClashSubscription(yaml);
  assert.ok(result);
  assert.equal(result.servers.length, 1);
  assert.equal(result.servers[0]?.host, '2001:db8::2');
});

test('json: flat array of clash-style proxies', () => {
  const json = JSON.stringify([
    { name: 'A', type: 'socks5', server: '1.1.1.1', port: 1080 },
    { name: 'B', type: 'http', server: '2.2.2.2', port: 8080, username: 'u', password: 'p' },
    { name: 'C', type: 'tuic', server: '3.3.3.3', port: 443 },
  ]);
  const result = parseJsonSubscription(json);
  assert.ok(result);
  assert.equal(result.servers.length, 2);
  assert.equal(result.unsupported.count, 1);
});

test('json: sing-box outbounds with server_port', () => {
  const json = JSON.stringify({
    outbounds: [
      { type: 'socks', tag: 'proxy-socks', server: '9.9.9.9', server_port: 1080 },
      { type: 'http', tag: 'proxy-http', server: '8.8.8.8', server_port: 8080 },
      { type: 'hysteria2', tag: 'hy2', server: '7.7.7.7', server_port: 443 },
      { type: 'direct', tag: 'direct' },
    ],
  });
  const result = parseJsonSubscription(json);
  assert.ok(result);
  assert.equal(result.servers.length, 2);
  assert.equal(result.unsupported.count, 1);
  assert.deepEqual(
    result.servers.map((s) => s.scheme),
    ['socks5', 'http'],
  );
});

test('json: v2rayN full config outbound', () => {
  const json = JSON.stringify({
    outbounds: [
      { tag: 'proxy', protocol: 'socks', settings: { servers: [{ address: '4.4.4.4', port: 1080 }] } },
      { tag: 'direct', protocol: 'freedom', settings: {} },
    ],
  });
  const result = parseJsonSubscription(json);
  assert.ok(result);
  assert.equal(result.servers.length, 1);
  assert.equal(result.servers[0]?.host, '4.4.4.4');
});

test('json: garbage is ignored, never thrown', () => {
  assert.equal(parseJsonSubscription('{"hello": 1}'), null);
  assert.equal(parseJsonSubscription('not json'), null);
  const detected = detectAndParse('{"hello": 1}');
  assert.equal(detected.result.servers.length, 0);
});

test('detect: html-ish or unknown payloads yield nothing', () => {
  const detected = detectAndParse('<!doctype html><html>nope</html>');
  assert.equal(detected.dialect, 'unknown');
  assert.equal(detected.result.servers.length, 0);
});

test('detect: huge line list is capped, not fatal', () => {
  const big = Array.from({ length: 6000 }, (_, i) => `socks5://10.0.0.${i % 250}:1080#S${i}`);
  const detected = detectAndParse(big.join('\n'));
  assert.equal(detected.dialect, 'lines');
  assert.ok(detected.result.servers.length > 0);
});
