/**
 * Popup controller.
 *
 * Strict separation of concerns:
 *  - this file renders; it never decides whether we are connected;
 *  - all state comes from the service worker's AppState;
 *  - user gestures that need Chrome's permission dialog (host access) are
 *    handled here, because chrome.permissions.request() requires a gesture.
 */

import type {
  AppState,
  BgRequest,
  BgResponse,
  CheckStepName,
  ConnectionState,
  ImportMeta,
  ImportResult,
  Notice,
  ProxyServer,
  Settings,
} from '../shared/types.ts';
import { isStateResponse } from '../shared/messages.ts';
import { analyzeInput, toOriginPattern } from '../core/link.ts';
import { schemeLabel } from '../core/proxy-config.ts';

const $ = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
};

const els = {
  app: $('app'),
  power: $<HTMLButtonElement>('btn-power'),
  connect: $<HTMLButtonElement>('btn-connect'),
  connectLabel: document.querySelector<HTMLSpanElement>('#btn-connect .button__label')!,
  recheck: $<HTMLButtonElement>('btn-recheck'),
  refresh: $<HTMLButtonElement>('btn-refresh'),
  details: $<HTMLButtonElement>('btn-details'),
  statusLabel: $('status-label'),
  statusServer: $('status-server'),
  statusMeta: $('status-meta'),

  importForm: $<HTMLFormElement>('import-form'),
  importUrl: $<HTMLInputElement>('subscription-url'),
  importButton: $<HTMLButtonElement>('btn-import'),
  importChip: $('import-chip'),
  importHint: $('import-hint'),

  searchWrap: $('server-search-wrap'),
  search: $<HTMLInputElement>('server-search'),
  filters: $('filters'),
  filterInclude: $<HTMLInputElement>('filter-include'),
  filterExclude: $<HTMLInputElement>('filter-exclude'),
  applyFilters: $<HTMLButtonElement>('btn-apply-filters'),
  filtersToggle: $<HTMLButtonElement>('btn-filters'),
  serverList: $<HTMLUListElement>('server-list'),
  serverCount: $('server-count'),
  serverEmpty: $('server-empty'),
  clear: $<HTMLButtonElement>('btn-clear'),

  toasts: $('toasts'),

  sheet: $('sheet'),
  scrim: $('scrim'),
  closeSheet: $<HTMLButtonElement>('btn-close-sheet'),
  checks: $<HTMLOListElement>('checks'),
  route: $('route'),
  importKv: $<HTMLDListElement>('import-kv'),
  connectionKv: $<HTMLDListElement>('connection-kv'),
  envKv: $<HTMLDListElement>('env-kv'),
  optExternal: $<HTMLInputElement>('opt-external'),
  optRemember: $<HTMLInputElement>('opt-remember'),
  optBypass: $<HTMLInputElement>('opt-bypass'),
  saveOptions: $<HTMLButtonElement>('btn-save-options'),
  clearAll: $<HTMLButtonElement>('btn-clear-all'),
};

let state: AppState | null = null;
let searchQuery = '';
let busy: 'idle' | 'importing' | 'connecting' = 'idle';
let lastRenderedServers = '';

/* ────────────────────────────── messaging ───────────────────────────── */

const send = async (message: BgRequest): Promise<BgResponse | null> => {
  try {
    const response = (await chrome.runtime.sendMessage(message)) as BgResponse | undefined;
    return response ?? null;
  } catch {
    toast({ kind: 'error', title: 'Нет связи с service worker', text: 'Перезапустите расширение на chrome://extensions.' });
    return null;
  }
};

const refresh = async (): Promise<void> => {
  const response = await send({ type: 'get_state' });
  if (response && isStateResponse(response)) {
    applyState(response.state);
  }
};

const applyState = (next: AppState): void => {
  const previous = state;
  state = next;
  lastRenderedServers = '';
  render();

  // New notices -> toasts (each shown once).
  if (previous) {
    const seen = new Set(previous.notices.map((n) => n.id));
    for (const notice of next.notices.filter((n) => !seen.has(n.id))) {
      toast({ kind: notice.kind, title: notice.title, text: notice.text });
    }
  }
};

/* ─────────────────────────────── render ─────────────────────────────── */

const PHASE_LABEL: Record<ConnectionState['phase'], string> = {
  disconnected: 'Disconnected',
  connecting: 'Connecting',
  connected: 'Connected',
  error: 'Disconnected',
};

const STEP_LABEL: Record<CheckStepName, string> = {
  capability: 'API прокси доступен',
  apply: 'Прокси применён',
  settings: 'Chrome применил настройку',
  probe: 'Запрос через прокси прошёл',
  external: 'Внешний IP изменился',
};

const render = (): void => {
  if (!state) return;
  const { connection, servers, settings } = state;
  const phase = connection.phase;
  els.app.dataset['phase'] = phase;

  renderStatus(connection, servers, settings);
  renderServers(servers, settings, connection);
  renderImportMeta(state.importMeta);
  renderSheet(connection, settings, state);
  renderControls(phase, servers.length);
};

const renderStatus = (connection: ConnectionState, servers: ProxyServer[], settings: Settings): void => {
  const server =
    servers.find((s) => s.id === connection.serverId) ??
    servers.find((s) => s.id === settings.selectedServerId) ??
    null;

  // The headline must never claim more than the worker proved.
  const label =
    connection.phase === 'connected'
      ? PHASE_LABEL.connected
      : connection.phase === 'connecting'
        ? PHASE_LABEL.connecting
        : connection.phase === 'error'
          ? 'Disconnected'
          : server
            ? PHASE_LABEL.disconnected
            : 'No server';
  els.statusLabel.textContent = label;

  if (connection.phase === 'connecting') {
    els.statusServer.textContent = server?.name ?? 'Подключение…';
    els.statusMeta.textContent = 'Проверяем, что трафик действительно идёт через прокси';
    return;
  }

  if (connection.phase === 'connected') {
    els.statusServer.textContent = server?.name ?? 'Сервер';
    const bits: string[] = [];
    if (connection.publicIp) bits.push(`Внешний IP ${connection.publicIp}`);
    const external = connection.steps.find((s) => s.name === 'external');
    if (external && !external.ok) bits.push('IP не проверен');
    const probe = connection.steps.find((s) => s.name === 'probe');
    if (probe?.detail) bits.push(`отклик ${probe.detail}`);
    els.statusMeta.textContent = bits.length ? bits.join(' · ') : 'Трафик Chrome идёт через прокси';
    return;
  }

  if (connection.phase === 'error') {
    els.statusServer.textContent = server?.name ?? 'Сервер';
    els.statusMeta.textContent = connection.error?.message ?? 'Ошибка подключения';
    return;
  }

  els.statusServer.textContent = server?.name ?? 'Сервер не выбран';
  els.statusMeta.textContent = server
    ? 'Браузер работает напрямую — прокси выключен'
    : 'Импортируйте подписку, чтобы выбрать сервер';
};

const renderControls = (phase: ConnectionState['phase'], serverCount: number): void => {
  const canConnect = serverCount > 0 && busy !== 'importing';
  const label =
    phase === 'connected' ? 'Disconnect' : phase === 'connecting' ? 'Отмена…' : 'Подключить';

  els.connectLabel.textContent = label;
  els.power.setAttribute('aria-label', phase === 'connected' ? 'Отключить прокси' : 'Подключить прокси');
  els.connect.disabled = phase === 'connecting' ? true : !canConnect;
  els.power.disabled = phase === 'connecting' ? true : !canConnect;
  els.recheck.classList.toggle('is-hidden', phase !== 'connected');

  const importBusy = busy === 'importing';
  els.importButton.disabled = importBusy;
  els.importButton.classList.toggle('is-busy', importBusy);
};

const renderServers = (
  servers: ProxyServer[],
  settings: Settings,
  connection: ConnectionState,
): void => {
  els.serverCount.textContent = String(servers.length);
  els.clear.classList.toggle('is-hidden', servers.length === 0);

  // Filters only make sense when a subscription produced the list.
  const hasOrigin = settings.subscriptionList.some((f) => Boolean(f.origin));
  els.filtersToggle.classList.toggle('is-hidden', !hasOrigin);
  if (!hasOrigin) els.filters.classList.add('is-hidden');
  if (document.activeElement !== els.filterInclude) {
    els.filterInclude.value = settings.subscriptionList[0]?.include ?? '';
  }
  if (document.activeElement !== els.filterExclude) {
    els.filterExclude.value = settings.subscriptionList[0]?.exclude ?? '';
  }

  const query = searchQuery.trim().toLowerCase();
  const visible = query
    ? servers.filter((server) =>
        `${server.name} ${server.host} ${schemeLabel(server)}`.toLowerCase().includes(query),
      )
    : servers;

  const signature = `${servers.map((s) => s.id).join(',')}|${settings.selectedServerId}|${connection.phase}|${connection.serverId}|${visible.length}|${query}`;
  if (signature === lastRenderedServers) return;
  lastRenderedServers = signature;

  // Search is only useful once the list is long enough to scroll.
  els.searchWrap.classList.toggle('is-hidden', servers.length < 8);
  if (servers.length < 8 && searchQuery) {
    searchQuery = '';
    els.search.value = '';
  }

  els.serverList.replaceChildren();
  els.serverEmpty.classList.toggle('is-hidden', servers.length > 0);

  if (visible.length === 0 && servers.length > 0) {
    const empty = document.createElement('li');
    empty.className = 'server-empty-match';
    empty.textContent = `Ничего не найдено по «${searchQuery.trim()}»`;
    els.serverList.append(empty);
    return;
  }

  for (const server of visible) {
    const selected = server.id === settings.selectedServerId;
    const live = connection.phase === 'connected' && connection.serverId === server.id;

    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'server';
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', String(selected));
    button.dataset['serverId'] = server.id;

    const avatar = document.createElement('span');
    avatar.className = 'server__avatar';
    const flag = firstFlag(server.name);
    const initials = document.createElement('span');
    initials.textContent = flag ?? initialsOf(server.name);
    avatar.append(initials);

    const body = document.createElement('span');
    body.className = 'server__body';

    const name = document.createElement('span');
    name.className = 'server__name';
    name.textContent = server.name;

    const endpoint = document.createElement('span');
    endpoint.className = 'server__endpoint';
    const scheme = document.createElement('span');
    scheme.className = 'server__scheme';
    scheme.textContent = schemeLabel(server);
    endpoint.append(scheme, document.createTextNode(`${server.host}:${server.port}`));
    if (server.unsupportedAuth) {
      const badge = document.createElement('span');
      badge.className = 'server__badge';
      badge.textContent = 'auth ≠ Chrome';
      endpoint.append(badge);
    }
    if (live) {
      const badge = document.createElement('span');
      badge.className = 'server__badge';
      badge.style.background = 'rgba(47,210,127,0.14)';
      badge.style.color = '#9df0c6';
      badge.textContent = 'active';
      endpoint.append(badge);
    }
    body.append(name, endpoint);

    const check = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    check.setAttribute('viewBox', '0 0 24 24');
    check.setAttribute('class', 'server__check');
    check.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M20 6 9 17l-5-5');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    check.append(path);

    button.append(avatar, body, check);
    button.title = `${server.name}\n${schemeLabel(server)} ${server.host}:${server.port}\nПКМ — скопировать адрес`;
    button.addEventListener('click', () => void selectServer(server.id));
    button.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      void copyEndpoint(server);
    });
    item.append(button);
    els.serverList.append(item);
  }
};

const renderImportMeta = (meta: ImportMeta | null): void => {
  if (!meta) {
    els.importChip.textContent = 'не импортирована';
    els.importChip.className = 'chip';
    return;
  }
  const date = new Date(meta.importedAt).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
  els.importChip.textContent = `${meta.serverCount} серверов · ${date}`;
  els.importChip.className = 'chip chip--on';
  els.importChip.title = `${meta.origin} · ${meta.dialect}`;
};

const renderSheet = (connection: ConnectionState, settings: Settings, appState: AppState): void => {
  // checks
  els.checks.replaceChildren();
  const knownSteps: CheckStepName[] = ['capability', 'apply', 'settings', 'probe', 'external'];
  for (const name of knownSteps) {
    const step = connection.steps.find((s) => s.name === name);
    if (!step) continue;
    const li = document.createElement('li');
    li.className = `check ${step.ok ? 'check--ok' : 'check--fail'}`;

    const mark = document.createElement('span');
    mark.className = 'check__mark';
    mark.textContent = step.ok ? '✓' : '!';

    const label = document.createElement('span');
    label.className = 'check__label';
    label.textContent = STEP_LABEL[name];

    li.append(mark, label);
    if (step.detail) {
      const detail = document.createElement('span');
      detail.className = 'check__detail';
      detail.textContent = step.detail;
      detail.title = step.detail;
      li.append(detail);
    }
    els.checks.append(li);
  }
  if (!connection.steps.length) {
    const li = document.createElement('li');
    li.className = 'check';
    const label = document.createElement('span');
    label.className = 'check__label';
    label.textContent = 'Проверки ещё не выполнялись';
    li.append(label);
    els.checks.append(li);
  }

  // route summary
  els.route.replaceChildren();
  const server = appState.servers.find((s) => s.id === connection.serverId) ?? null;
  if (server) {
    const pill = (text: string): HTMLElement => {
      const span = document.createElement('span');
      span.className = 'route__pill';
      span.textContent = text;
      return span;
    };
    const arrow = (): HTMLElement => {
      const span = document.createElement('span');
      span.className = 'route__arrow';
      span.textContent = '→';
      return span;
    };
    els.route.append(pill('Chrome'), arrow(), pill(`${schemeLabel(server)} ${server.host}:${server.port}`), arrow(), pill('Internet'));
    if (connection.publicIp) {
      els.route.append(arrow(), pill(`IP ${connection.publicIp}`));
    }
  } else {
    const span = document.createElement('span');
    span.className = 'route__pill';
    span.textContent = 'Браузер → напрямую';
    els.route.append(span);
  }

  renderImportKv(appState.importMeta);
  renderConnectionKv(connection, settings);
  renderEnvKv(appState);

  els.optExternal.checked = settings.externalProbe;
  els.optRemember.checked = settings.rememberProxyAuth;
  if (document.activeElement !== els.optBypass) {
    els.optBypass.value = settings.bypassList.join(', ');
  }
  els.optBypass.placeholder = 'localhost, 127.0.0.1, <local>';
};

const kv = (parent: HTMLElement, label: string, value: string, cls?: string): void => {
  const dt = document.createElement('dt');
  dt.textContent = label;
  const dd = document.createElement('dd');
  dd.textContent = value;
  if (cls) dd.className = cls;
  parent.append(dt, dd);
};

const renderImportKv = (meta: ImportMeta | null): void => {
  els.importKv.replaceChildren();
  if (!meta) {
    kv(els.importKv, 'Статус', 'Подписка не импортирована');
    return;
  }
  kv(els.importKv, 'Источник', meta.origin);
  kv(els.importKv, 'Токен', meta.tokenHint ? `${meta.tokenHint}••••` : '—');
  kv(els.importKv, 'Формат', meta.dialect);
  kv(els.importKv, 'Серверов', String(meta.serverCount));
  if (meta.unsupportedCount > 0) {
    kv(els.importKv, 'Без поддержки', `${meta.unsupportedCount} (нужен внешний движок)`, 'bad');
  }
  kv(els.importKv, 'Импорт', new Date(meta.importedAt).toLocaleString('ru-RU'));
  if (meta.title) kv(els.importKv, 'Название', meta.title);
};

const renderConnectionKv = (connection: ConnectionState, settings: Settings): void => {
  els.connectionKv.replaceChildren();
  kv(els.connectionKv, 'Фаза', PHASE_LABEL[connection.phase]);
  if (connection.error) kv(els.connectionKv, 'Код ошибки', connection.error.code, 'bad');
  if (connection.connectedAt) {
    kv(els.connectionKv, 'Подключено', new Date(connection.connectedAt).toLocaleTimeString('ru-RU'));
  }
  kv(els.connectionKv, 'Public IP', connection.publicIp ?? (settings.externalProbe ? 'не проверен' : 'проверка выключена'));
  kv(els.connectionKv, 'Уровень контроля', connection.levelOfControl ?? '—');
  kv(els.connectionKv, 'Таймаут проверки', `${settings.probeTimeoutMs / 1000} c`);
  kv(els.connectionKv, 'Bypass', settings.bypassList.join(', ') || '—');
};

const renderEnvKv = (appState: AppState): void => {
  els.envKv.replaceChildren();
  kv(els.envKv, 'Версия', appState.env.version);
  kv(els.envKv, 'chrome.proxy', appState.env.hasProxyApi ? 'доступен' : 'недоступен', appState.env.hasProxyApi ? 'ok' : 'bad');
  kv(els.envKv, 'Proxy auth', appState.env.authSupported ? 'поддерживается' : 'нет', appState.env.authSupported ? 'ok' : 'bad');
  // Defensive: the worker always sends this, but an older cached state in a
  // half-upgraded profile must not break the panel.
  const perm = appState.permissions ?? { allGranted: true, granted: 0, total: 0 };
  kv(
    els.envKv,
    'Доступ к подписке',
    perm.total === 0
      ? 'не требуется'
      : perm.allGranted
        ? `выдан (${perm.total})`
        : `нет ${perm.total - perm.granted} из ${perm.total}`,
    perm.total === 0 || perm.allGranted ? 'ok' : 'bad',
  );
};

/* ─────────────────────────────── actions ────────────────────────────── */

const withBusy = async (mode: 'importing' | 'connecting', fn: () => Promise<void>): Promise<void> => {
  busy = mode;
  render();
  try {
    await fn();
  } finally {
    busy = 'idle';
    render();
  }
};

const selectServer = async (serverId: string): Promise<void> => {
  if (!state || busy !== 'idle') return;
  if (state.settings.selectedServerId === serverId && state.connection.phase !== 'connected') return;

  const response = await send({ type: 'select_server', serverId });
  if (response && isStateResponse(response)) applyState(response.state);
};

const connectOrDisconnect = async (): Promise<void> => {
  if (!state || busy === 'connecting') return;

  if (state.connection.phase === 'connected') {
    const response = await send({ type: 'disconnect' });
    if (response && isStateResponse(response)) applyState(response.state);
    return;
  }
  if (!state.servers.length) {
    els.importUrl.focus();
    return;
  }

  await withBusy('connecting', async () => {
    // The worker can take many seconds (probe + external IP); show progress
    // immediately and then render the settled state.
    els.app.dataset['phase'] = 'connecting';
    els.statusLabel.textContent = 'Connecting';
    els.statusServer.textContent =
      state?.servers.find((s) => s.id === state?.settings.selectedServerId)?.name ?? 'Подключение…';
    els.statusMeta.textContent = 'Проверяем, что трафик действительно идёт через прокси';

    const response = await send({ type: 'connect' });
    if (response && isStateResponse(response)) applyState(response.state);
    else await refresh();
  });
};

/**
 * Request host access for the subscription origin before the worker fetches it.
 * Chrome requires an armed user gesture for permissions.request(), so this must
 * run synchronously from the submit handler (no awaits before it).
 */
const ensureHostPermission = async (url: string, twinOrigin?: string | null): Promise<boolean> => {
  const pattern = toOriginPattern(url);
  if (!pattern) return true; // direct server links need no fetch

  try {
    if (await chrome.permissions.contains({ origins: [pattern] })) return true;
    const origins = twinOrigin && twinOrigin !== pattern ? [pattern, twinOrigin] : [pattern];
    try {
      if (await chrome.permissions.request({ origins })) return true;
    } catch {
      // requesting both at once can fail on some Chrome builds; retry narrowly
    }
    return await chrome.permissions.request({ origins: [pattern] });
  } catch {
    return false;
  }
};

const importSubscription = async (rawUrl: string, skipPermission = false): Promise<void> => {
  const analysis = analyzeInput(rawUrl);
  if (analysis.kind === 'invalid') {
    markInvalid(true);
    toast({ kind: 'error', title: 'Ссылка не принята', text: analysis.reason });
    return;
  }
  markInvalid(false);

  if (analysis.kind === 'subscription' && !skipPermission) {
    if (analysis.insecure) {
      toast({
        kind: 'warn',
        title: 'Небезопасная ссылка',
        text: 'Подписка загружается по http. Токен подписки передаётся открыто — лучше использовать https.',
      });
    }
    const granted = await ensureHostPermission(analysis.url, analysis.twinOrigin);
    if (!granted) {
      toast({
        kind: 'warn',
        title: 'Нужен доступ к домену',
        text: 'Без разрешения браузер не даст скачать подписку. Можно добавить только этот домен.',
      });
      return;
    }
  }

  await withBusy('importing', async () => {
    const response = await send({ type: 'import_subscription', url: rawUrl });
    if (!response || response.type !== 'import') {
      toast({ kind: 'error', title: 'Импорт не выполнен', text: 'Service worker не ответил.' });
      return;
    }
    const result: ImportResult = response.result;
    if (!result.ok) {
      // A cross-host redirect needs one more explicit grant, then a retry.
      if (result.error?.code === 'permission_required' && result.error.origin) {
        const origin = result.error.origin;
        const approved = await chrome.permissions
          .request({ origins: [origin] })
          .catch(() => false);
        if (approved) {
          toast({ kind: 'info', title: 'Домен разрешён', text: `Повторяем импорт через ${origin.replace('/*', '')}` });
          await importSubscription(rawUrl, true);
          return;
        }
        toast({ kind: 'warn', title: 'Домен не разрешён', text: result.error.message });
        return;
      }
      if (result.error) {
        toast({ kind: 'error', title: 'Импорт не выполнен', text: result.error.message });
      }
      return;
    }

    for (const warning of result.warnings.slice(0, 2)) {
      toast({ kind: 'warn', title: 'Замечание', text: warning });
    }
    toast({
      kind: 'success',
      title: 'Подписка импортирована',
      text: summaryOf(result),
    });
    els.importUrl.value = '';
    await refresh();
    els.serverList.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
};

const summaryOf = (result: ImportResult): string => {
  const total = result.servers.length;
  const meta = result.meta;
  const unsupported = meta && meta.unsupportedCount > 0 ? `, ${meta.unsupportedCount} без поддержки` : '';
  return `${total} ${pluralServers(total)}${unsupported} · ${meta?.dialect ?? 'unknown'}`;
};

const pluralServers = (n: number): string => {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return 'сервер';
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return 'сервера';
  return 'серверов';
};

const markInvalid = (invalid: boolean): void => {
  const field = els.importUrl.closest('.field');
  field?.classList.toggle('is-invalid', invalid);
  if (invalid) els.importUrl.setAttribute('aria-invalid', 'true');
  else els.importUrl.removeAttribute('aria-invalid');
};

const copyEndpoint = async (server: ProxyServer): Promise<void> => {
  const text = `${schemeLabel(server).toLowerCase()}://${server.host}:${server.port}`;
  try {
    await navigator.clipboard.writeText(text);
    toast({ kind: 'success', title: 'Адрес скопирован', text });
  } catch {
    toast({ kind: 'warn', title: 'Не удалось скопировать', text });
  }
};

/* ─────────────────────────────── toasts ─────────────────────────────── */

const ICONS: Record<Notice['kind'], string> = {
  success: '✓',
  info: 'i',
  warn: '!',
  error: '!',
};

const toast = (notice: Omit<Notice, 'id'>): void => {
  const element = document.createElement('div');
  element.className = `toast toast--${notice.kind}`;

  const icon = document.createElement('span');
  icon.className = 'toast__icon';
  icon.textContent = ICONS[notice.kind];

  const body = document.createElement('div');
  body.className = 'toast__body';
  const title = document.createElement('p');
  title.className = 'toast__title';
  title.textContent = notice.title;
  body.append(title);
  if (notice.text) {
    const text = document.createElement('p');
    text.className = 'toast__text';
    text.textContent = notice.text;
    body.append(text);
  }

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'toast__close';
  close.textContent = '×';
  close.setAttribute('aria-label', 'Закрыть');
  close.addEventListener('click', () => dismiss());

  element.append(icon, body, close);
  els.toasts.append(element);

  let timer = window.setTimeout(dismiss, notice.kind === 'error' ? 7_500 : 5_000);
  function dismiss(): void {
    window.clearTimeout(timer);
    element.classList.add('is-leaving');
    window.setTimeout(() => element.remove(), 240);
  }
  element.addEventListener('mouseenter', () => window.clearTimeout(timer));
  element.addEventListener('mouseleave', () => {
    timer = window.setTimeout(dismiss, 2_500);
  });
};

/* ─────────────────────────────── sheet ──────────────────────────────── */

const openSheet = (): void => {
  els.app.classList.add('sheet-open');
  els.sheet.setAttribute('aria-hidden', 'false');
};

const closeSheet = (): void => {
  els.app.classList.remove('sheet-open');
  els.sheet.setAttribute('aria-hidden', 'true');
};

/* ──────────────────────────── tiny helpers ──────────────────────────── */

const firstFlag = (name: string): string | null => {
  const match = /\p{Regional_Indicator}{2}/u.exec(name);
  return match ? match[0] : null;
};

const initialsOf = (name: string): string => {
  const words = name.split(/[\s·|/]+/).filter((w) => /\p{L}|\p{N}/u.test(w));
  const letters = words.slice(0, 2).map((w) => [...w][0] ?? '');
  return (letters.join('') || '?').toUpperCase().slice(0, 2);
};

/* ────────────────────────────── wiring ──────────────────────────────── */

els.power.addEventListener('click', () => void connectOrDisconnect());
els.connect.addEventListener('click', () => void connectOrDisconnect());

els.recheck.addEventListener('click', () => {
  void withBusy('connecting', async () => {
    const response = await send({ type: 'recheck' });
    if (response && isStateResponse(response)) applyState(response.state);
  });
});

els.refresh.addEventListener('click', () => {
  els.refresh.classList.add('is-spinning');
  void refresh().finally(() => window.setTimeout(() => els.refresh.classList.remove('is-spinning'), 500));
});

els.importForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const value = els.importUrl.value.trim();
  if (!value) {
    markInvalid(true);
    els.importUrl.focus();
    return;
  }
  void importSubscription(value);
});

els.importUrl.addEventListener('input', () => markInvalid(false));

els.importUrl.addEventListener('paste', () => {
  // Let the browser apply the paste, then trim and validate visually.
  window.setTimeout(() => {
    els.importUrl.value = els.importUrl.value.trim();
    markInvalid(false);
  }, 0);
});

els.search.addEventListener('input', () => {
  searchQuery = els.search.value;
  lastRenderedServers = '';
  if (state) render();
});

els.search.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    els.search.value = '';
    searchQuery = '';
    lastRenderedServers = '';
    if (state) render();
  }
});

els.filtersToggle.addEventListener('click', () => {
  els.filters.classList.toggle('is-hidden');
  const open = !els.filters.classList.contains('is-hidden');
  els.filtersToggle.textContent = open ? 'Скрыть' : 'Фильтр';
  if (open) els.filterInclude.focus();
});

els.applyFilters.addEventListener('click', () => {
  void (async () => {
    const include = els.filterInclude.value.trim();
    const exclude = els.filterExclude.value.trim();
    const template = state?.settings.subscriptionList[0];
    if (!template) return;

    const response = await send({
      type: 'update_settings',
      patch: {
        subscriptionList: [{ ...template, include, exclude }],
      },
    });
    if (response && isStateResponse(response)) {
      applyState(response.state);
      els.filtersToggle.textContent = 'Скрыть';
      toast({
        kind: 'info',
        title: 'Фильтр сохранён',
        text: 'Он применится при следующем Import этой подписки.',
      });
    }
  })();
});

els.clear.addEventListener('click', () => {
  void (async () => {
    const response = await send({ type: 'clear_subscription' });
    if (response && isStateResponse(response)) {
      applyState(response.state);
      toast({ kind: 'info', title: 'Серверы удалены', text: 'Импортированные данные стёрты из локального хранилища.' });
    }
  })();
});

els.clearAll.addEventListener('click', () => {
  const armed = els.clearAll.dataset['armed'] === '1';
  if (!armed) {
    // Two-step confirmation: destructive actions should not be one misclick.
    els.clearAll.dataset['armed'] = '1';
    els.clearAll.textContent = 'Нажмите ещё раз, чтобы удалить всё';
    window.setTimeout(() => {
      if (els.clearAll.dataset['armed'] !== '1') return;
      delete els.clearAll.dataset['armed'];
      els.clearAll.textContent = 'Удалить подписку и серверы';
    }, 4000);
    return;
  }
  delete els.clearAll.dataset['armed'];
  els.clearAll.textContent = 'Удалить подписку и серверы';

  // Disconnect first so the browser never keeps routing through a server
  // whose definition is about to be deleted.
  void (async () => {
    if (state?.connection.phase === 'connected' || state?.connection.phase === 'connecting') {
      await send({ type: 'disconnect' });
    }
    const response = await send({ type: 'clear_subscription' });
    if (response && isStateResponse(response)) {
      applyState(response.state);
      closeSheet();
      toast({ kind: 'info', title: 'Данные удалены', text: 'Локальное хранилище очищено.' });
    }
  })();
});

els.details.addEventListener('click', openSheet);
els.closeSheet.addEventListener('click', closeSheet);
els.scrim.addEventListener('click', closeSheet);

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (els.app.classList.contains('sheet-open')) closeSheet();
  }
});

// Drag the sheet down to close (mouse + touch, no dependencies).
{
  const grabber = $('sheet-grabber');
  let startY = 0;
  let dragging = false;
  const onDown = (event: PointerEvent): void => {
    dragging = true;
    startY = event.clientY;
    grabber.setPointerCapture(event.pointerId);
  };
  const onUp = (event: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    if (event.clientY - startY > 60) closeSheet();
  };
  grabber.addEventListener('pointerdown', onDown);
  grabber.addEventListener('pointerup', onUp);
}

const saveOptions = async (): Promise<void> => {
  const bypassList = els.optBypass.value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const response = await send({
    type: 'update_settings',
    patch: {
      externalProbe: els.optExternal.checked,
      rememberProxyAuth: els.optRemember.checked,
      bypassList,
    },
  });
  if (response && isStateResponse(response)) {
    applyState(response.state);
    toast({ kind: 'success', title: 'Настройки сохранены' });
  }
};

els.saveOptions.addEventListener('click', () => void saveOptions());

/* ─────────────────────── worker-driven updates ──────────────────────── */

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (!('connection' in changes) && !('settings' in changes) && !('servers' in changes) && !('notices' in changes)) {
    return;
  }
  void refresh();
});

chrome.runtime.onMessage.addListener((message: { type?: string }) => {
  if (message?.type === 'state_updated') void refresh();
  return false;
});

/* ──────────────────────────────── init ──────────────────────────────── */

void (async () => {
  await refresh();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refresh();
  });

  // Hint shown under the field when the list is empty on first run.
  const current = state as AppState | null;
  if (current && current.servers.length === 0 && !current.importMeta) {
    els.importHint.textContent =
      'Ссылка обрабатывается локально. Поддерживаются base64/plain URI, Clash YAML и JSON подписки.';
  }
  els.importUrl.focus({ preventScroll: true });
})();

