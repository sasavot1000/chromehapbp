/**
 * Builds a standalone, self-contained preview of the popup in `preview/`.
 *
 * Why: the popup is a Chrome extension page — opening dist/popup/popup.html
 * directly in a tab would show an empty shell because `chrome.runtime` is
 * missing. The preview injects a faithful mock of the extension APIs with
 * realistic demo data so the UI (including the connected / error / sheet
 * states) can be reviewed in any browser without loading the extension.
 *
 * The mock never ships in `dist/`: Chrome loads the real popup there.
 */

import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, 'dist');
const out = join(root, 'preview');

const html = await readFile(join(dist, 'popup/popup.html'), 'utf8');
const css = await readFile(join(dist, 'popup/popup.css'), 'utf8');
const js = await readFile(join(dist, 'popup/popup.js'), 'utf8');

const mock = `
/* ───────────────────── preview-only chrome API mock ───────────────────── */
const demo = {
  servers: [
    { id: 'a1', name: '🇳🇱 NL · Amsterdam', group: '🇳🇱 NL', scheme: 'socks5', host: 'ams1.veil-demo.net', port: 1080, source: 'socks5', hasInlineAuth: false, unsupportedAuth: false },
    { id: 'b2', name: '🇩🇪 DE · Frankfurt', group: '🇩🇪 DE', scheme: 'http', host: 'fra2.veil-demo.net', port: 8080, source: 'http', hasInlineAuth: false, unsupportedAuth: false },
    { id: 'c3', name: '🇫🇮 FI · Helsinki', group: '🇫🇮 FI', scheme: 'https', host: 'hel1.veil-demo.net', port: 443, source: 'https', hasInlineAuth: true, unsupportedAuth: false },
    { id: 'd4', name: '🇺🇸 US · Ashburn', group: '🇺🇸 US', scheme: 'socks5', host: 'iad3.veil-demo.net', port: 1080, source: 'socks5', hasInlineAuth: false, unsupportedAuth: false },
    { id: 'e5', name: '🇯🇵 JP · Tokyo', group: '🇯🇵 JP', scheme: 'http', host: 'nrt1.veil-demo.net', port: 3128, source: 'http', hasInlineAuth: false, unsupportedAuth: false },
  ],
  settings: {
    schemaVersion: 1, subscriptionList: [], selectedServerId: 'a1', desiredConnected: false,
    bypassList: ['localhost', '127.0.0.1', '[::1]', '<local>'],
    connectTimeoutMs: 12000, probeTimeoutMs: 6000,
    allowPrivateNetworkAccess: false, externalProbe: true, rememberProxyAuth: true, theme: 'dark',
  },
  importMeta: { origin: 'https://sub.example.com', tokenHint: 'a1b2', fingerprint: 'x', serverCount: 5,
    unsupportedCount: 3, dialect: 'clash-yaml', importedAt: Date.now() - 36e5, title: 'Veil Demo' },
  connection: { phase: 'disconnected', serverId: 'a1', steps: [], levelOfControl: 'controlled_by_this_extension', connectedAt: null, publicIp: null, error: null },
  notices: [],
  permissions: { allGranted: false, granted: 0, total: 1 },
  env: { version: '1.0.0', hasProxyApi: true, authSupported: true },
};
const scenario = new URLSearchParams(location.search).get('state') || 'disconnected';
if (scenario === 'connected') {
  demo.connection = {
    phase: 'connected', serverId: 'a1', connectedAt: Date.now() - 42e5, publicIp: '185.44.12.9',
    levelOfControl: 'controlled_by_this_extension', error: null,
    steps: [
      { name: 'capability', ok: true }, { name: 'apply', ok: true }, { name: 'settings', ok: true },
      { name: 'probe', ok: true, detail: '182 ms' }, { name: 'external', ok: true, detail: '185.44.12.9' },
    ],
  };
}
if (scenario === 'connecting') {
  demo.connection = { ...demo.connection, phase: 'connecting', steps: [], error: null };
}
if (scenario === 'error') {
  demo.connection = {
    ...demo.connection, phase: 'error', connectedAt: null, publicIp: null,
    steps: [
      { name: 'capability', ok: true }, { name: 'apply', ok: true }, { name: 'settings', ok: true },
      { name: 'probe', ok: false, detail: 'proxy_unreachable' },
    ],
    error: { code: 'probe_failed', message: 'Прокси применён, но запрос через него не прошёл: прокси недоступен.' },
  };
}
const state = () => JSON.parse(JSON.stringify(demo));
const listeners = [];
globalThis.chrome = {
  runtime: {
    getManifest: () => ({ version: '1.0.0' }),
    sendMessage: async (msg) => {
      if (msg.type === 'get_state') return { type: 'state', state: state() };
      if (msg.type === 'connect') {
        demo.connection = { ...demo.connection, phase: 'connected', serverId: demo.settings.selectedServerId,
          connectedAt: Date.now(), publicIp: '185.44.12.9',
          steps: [{ name: 'capability', ok: true }, { name: 'apply', ok: true }, { name: 'settings', ok: true },
                  { name: 'probe', ok: true, detail: '164 ms' }, { name: 'external', ok: true, detail: '185.44.12.9' }],
          error: null };
        return { type: 'state', state: state() };
      }
      if (msg.type === 'disconnect') {
        demo.connection = { phase: 'disconnected', serverId: demo.settings.selectedServerId, steps: [],
          levelOfControl: null, connectedAt: null, publicIp: null, error: null };
        return { type: 'state', state: state() };
      }
      if (msg.type === 'select_server') {
        demo.settings.selectedServerId = msg.serverId;
        demo.connection = { ...demo.connection, phase: 'disconnected', steps: [], connectedAt: null, publicIp: null };
        return { type: 'state', state: state() };
      }
      if (msg.type === 'import_subscription') {
        demo.importMeta = { origin: 'https://sub.example.com', tokenHint: 'f81c', fingerprint: 'y',
          serverCount: 5, unsupportedCount: 3, dialect: 'clash-yaml', importedAt: Date.now(), title: 'Veil Demo' };
        return { type: 'import', result: { ok: true, servers: demo.servers, selectedServerId: 'a1',
          meta: demo.importMeta, skipped: { total: 8, unsupported: 3, duplicates: 0 },
          warnings: ['3 конфигурации не поддерживаются Chrome без внешнего движка (vless: 2, hysteria2: 1).'],
          error: null } };
      }
      if (msg.type === 'update_settings') {
        Object.assign(demo.settings, msg.patch);
        return { type: 'state', state: state() };
      }
      if (msg.type === 'clear_subscription') {
        demo.servers = [];
        return { type: 'state', state: state() };
      }
      return { type: 'state', state: state() };
    },
    onMessage: { addListener: (fn) => listeners.push(fn) },
  },
  storage: { onChanged: { addListener: () => undefined } },
  permissions: {
    contains: async () => false,
    request: async () => true,
  },
};
`;

const standalone = html
  .replace('<link rel="stylesheet" href="popup.css" />', `<style>\n${css}\n</style>`)
  .replace('<script type="module" src="popup.js"></script>', `<script>\n${mock}\n</script>\n<script type="module">\n${js}\n</script>`);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await writeFile(join(out, 'index.html'), standalone, 'utf8');
await writeFile(join(out, 'popup.css'), css, 'utf8');
for (const icon of ['16', '32', '48', '128']) {
  const png = await readFile(join(dist, `icons/icon-${icon}.png`));
  await writeFile(join(out, `icon-${icon}.png`), png);
}
console.log(`preview → ${join(out, 'index.html')}  (?state=connected|connecting|error)`);
