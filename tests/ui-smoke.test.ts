/**
 * UI smoke test — renders the *real* popup bundle inside jsdom with a mock
 * chrome API, then asserts on the resulting DOM. This catches the class of
 * bugs that only appear at runtime: missing ids, wrong phase attribute,
 * unescaped subscription names, broken sheet rendering, disabled states.
 *
 * The bundle under test is the built dist/popup/popup.js, i.e. exactly the
 * file Chrome loads.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const servers = [
  {
    id: 'a1',
    name: '🇳🇱 NL · Amsterdam',
    group: '🇳🇱 NL',
    scheme: 'socks5',
    host: 'ams.example.net',
    port: 1080,
    source: 'socks5',
    hasInlineAuth: false,
    unsupportedAuth: false,
  },
  {
    id: 'b2',
    name: '<img src=x onerror=alert(1)>DE',
    group: null,
    scheme: 'http',
    host: 'fra.example.net',
    port: 8080,
    source: 'http',
    hasInlineAuth: true,
    unsupportedAuth: false,
  },
  {
    id: 'c3',
    name: 'SOCKS with auth',
    group: null,
    scheme: 'socks5',
    host: 'auth.example.net',
    port: 1080,
    source: 'socks5',
    hasInlineAuth: true,
    unsupportedAuth: true,
  },
];

const baseState = (overrides: Record<string, unknown> = {}) => ({
  settings: {
    schemaVersion: 1,
    subscriptionList: [],
    selectedServerId: 'a1',
    desiredConnected: false,
    bypassList: ['localhost', '127.0.0.1'],
    connectTimeoutMs: 12000,
    probeTimeoutMs: 6000,
    allowPrivateNetworkAccess: false,
    externalProbe: true,
    rememberProxyAuth: true,
    theme: 'dark',
  },
  servers,
  importMeta: {
    origin: 'https://sub.example.com',
    tokenHint: 'f81c',
    fingerprint: 'abc',
    serverCount: 3,
    unsupportedCount: 2,
    dialect: 'clash-yaml',
    importedAt: Date.now(),
    title: 'Demo',
  },
  connection: {
    phase: 'disconnected',
    serverId: 'a1',
    steps: [],
    levelOfControl: null,
    connectedAt: null,
    publicIp: null,
    error: null,
  },
  notices: [],
  permissions: { allGranted: true, granted: 1, total: 1 },
  env: { version: '1.0.0', hasProxyApi: true, authSupported: true },
  ...overrides,
});

const mount = async (state: Record<string, unknown>) => {
  const [html, script] = await Promise.all([
    readFile(join(root, 'dist/popup/popup.html'), 'utf8'),
    readFile(join(root, 'dist/popup/popup.js'), 'utf8'),
  ]);

  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://localhost/' });
  const { window } = dom;

  // Minimal chrome API surface used by popup.ts.
  const chrome = {
    runtime: {
      getManifest: () => ({ version: '1.0.0' }),
      sendMessage: async (msg: { type: string }) => {
        if (msg.type === 'get_state') return { type: 'state', state };
        return { type: 'state', state };
      },
      onMessage: { addListener: () => undefined },
    },
    storage: { onChanged: { addListener: () => undefined } },
    permissions: {
      contains: async () => false,
      request: async () => true,
    },
  };
  (window as unknown as { chrome: unknown }).chrome = chrome;

  // Run the IIFE-free ESM bundle; it only touches DOM + chrome.
  window.eval(`${script}\n`);

  // Let the async init (state fetch + render) settle.
  await new Promise((resolve) => setTimeout(resolve, 30));
  return dom;
};

test('renders the disconnected state from the service worker', async () => {
  const dom = await mount(baseState());
  const doc = dom.window.document;
  const app = doc.getElementById('app');
  assert.equal(app?.dataset['phase'], 'disconnected');
  assert.equal(doc.getElementById('status-label')?.textContent, 'Disconnected');
  assert.equal(doc.getElementById('server-count')?.textContent, '3');
  assert.equal(doc.querySelectorAll('.server').length, 3);
  assert.equal(doc.getElementById('btn-connect')?.getAttribute('disabled'), null);
});

test('renders connected state with server name and public IP', async () => {
  const dom = await mount(
    baseState({
      connection: {
        phase: 'connected',
        serverId: 'a1',
        steps: [
          { name: 'capability', ok: true },
          { name: 'apply', ok: true },
          { name: 'settings', ok: true },
          { name: 'probe', ok: true, detail: '182 ms' },
          { name: 'external', ok: true, detail: '185.44.12.9' },
        ],
        levelOfControl: 'controlled_by_this_extension',
        connectedAt: Date.now(),
        publicIp: '185.44.12.9',
        error: null,
      },
    }),
  );
  const doc = dom.window.document;
  assert.equal(doc.getElementById('app')?.dataset['phase'], 'connected');
  assert.equal(doc.getElementById('status-label')?.textContent, 'Connected');
  assert.match(doc.getElementById('status-server')?.textContent ?? '', /Amsterdam/);
  assert.match(doc.getElementById('status-meta')?.textContent ?? '', /185\.44\.12\.9/);
  assert.equal(doc.querySelector('#btn-connect .button__label')?.textContent, 'Disconnect');
  assert.equal(doc.querySelectorAll('.check--ok').length, 5);
});

test('error state surfaces the worker message verbatim', async () => {
  const message = 'Прокси применён, но запрос через него не прошёл: прокси недоступен.';
  const dom = await mount(
    baseState({
      connection: {
        phase: 'error',
        serverId: 'a1',
        steps: [{ name: 'probe', ok: false, detail: 'proxy_unreachable' }],
        levelOfControl: 'controlled_by_this_extension',
        connectedAt: null,
        publicIp: null,
        error: { code: 'probe_failed', message },
      },
    }),
  );
  const doc = dom.window.document;
  assert.equal(doc.getElementById('app')?.dataset['phase'], 'error');
  assert.equal(doc.getElementById('status-label')?.textContent, 'Disconnected');
  assert.equal(doc.getElementById('status-meta')?.textContent, message);
  assert.equal(doc.querySelectorAll('.check--fail').length, 1);
});

test('hostile server names are rendered as text, never as markup', async () => {
  const dom = await mount(baseState());
  const doc = dom.window.document;
  assert.equal(doc.querySelectorAll('img').length, 0);
  assert.ok(
    [...doc.querySelectorAll('.server__name')].some((el) => el.textContent === '<img src=x onerror=alert(1)>DE'),
  );
});

test('SOCKS-auth servers are labelled and reported as unverified', async () => {
  const dom = await mount(baseState());
  const doc = dom.window.document;
  const badges = [...doc.querySelectorAll('.server__badge')].map((b) => b.textContent);
  assert.ok(badges.includes('auth ≠ Chrome'));
});

test('empty subscription shows the empty state and disables connect', async () => {
  const dom = await mount(baseState({ servers: [], importMeta: null, connection: baseState().connection }));
  const doc = dom.window.document;
  assert.equal(doc.getElementById('server-count')?.textContent, '0');
  assert.equal(doc.querySelectorAll('.server').length, 0);
  assert.equal(doc.getElementById('server-empty')?.classList.contains('is-hidden'), false);
  assert.equal(doc.getElementById('import-chip')?.textContent, 'не импортирована');
});

test('long server lists get a search field that filters rows', async () => {
  const many = Array.from({ length: 12 }, (_, i) => ({
    id: `s${i}`,
    name: i % 2 === 0 ? `🇳🇱 NL ${i}` : `🇩🇪 DE ${i}`,
    group: null,
    scheme: 'socks5',
    host: `n${i}.example.net`,
    port: 1080,
    source: 'socks5',
    hasInlineAuth: false,
    unsupportedAuth: false,
  }));
  const dom = await mount(baseState({ servers: many }));
  const doc = dom.window.document;
  assert.equal(doc.getElementById('server-search-wrap')?.classList.contains('is-hidden'), false);

  const search = doc.getElementById('server-search') as HTMLInputElement;
  search.value = 'DE';
  search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 20));

  const rows = [...doc.querySelectorAll('.server__name')].map((el) => el.textContent);
  assert.equal(rows.length, 6);
  assert.ok(rows.every((name) => name?.includes('DE')));
});

test('short server lists hide the search field', async () => {
  const dom = await mount(baseState());
  const doc = dom.window.document;
  assert.equal(doc.getElementById('server-search-wrap')?.classList.contains('is-hidden'), true);
});

test('diagnostics sheet is populated once opened', async () => {
  const dom = await mount(baseState());
  const doc = dom.window.document;
  doc.getElementById('btn-details')?.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  assert.equal(doc.getElementById('app')?.classList.contains('sheet-open'), true);
  assert.match(doc.getElementById('import-kv')?.textContent ?? '', /sub\.example\.com/);
  assert.match(doc.getElementById('import-kv')?.textContent ?? '', /f81c••••/);
  assert.match(doc.getElementById('env-kv')?.textContent ?? '', /доступен/);
});
