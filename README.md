# Veil — Browser Proxy (Chrome MV3)

Расширение для Chrome, которое **управляет прокси-настройками только браузера**: импортирует подписку,
показывает серверы, подключается и — главное — **проверяет, что трафик действительно идёт через прокси**,
прежде чем показать «Connected».

> Это не VPN-приложение и не замена Happ/Incy. Ниже честно описано, что в принципе можно сделать
> средствами Chrome Extension, а что нельзя без внешнего сетевого движка.

---

## 1. Что реально может Chrome Extension

| Возможность | API | Реальность |
|---|---|---|
| Направить HTTP/HTTPS-трафик браузера в HTTP(S)-прокси | `chrome.proxy` (`fixed_servers`) | ✅ работает, включая CONNECT-туннели для https-сайтов |
| Направить трафик в SOCKS4 / SOCKS5 | `chrome.proxy` | ✅ без авторизации; ❌ с логином/паролем (см. ниже) |
| Авторизация на прокси | `chrome.webRequest.onAuthRequired` + `webRequestAuthProvider` (`asyncBlocking`, Chrome 108+) | ✅ для HTTP/HTTPS-прокси; ❌ для SOCKS5 |
| Проверить, что прокси жив и трафик идёт через него | `fetch` к фиксированному 204-endpoint + `chrome.proxy.settings.get()` | ✅ |
| Узнать публичный IP выхода | `fetch` к api.ipify.org (отключаемо) | ✅ |
| Работать при перезапуске браузера | `chrome.runtime.onStartup` + `chrome.storage.local` | ✅ |
| **VLESS / VMess / Trojan / Shadowsocks / Hysteria2 / TUIC / WireGuard** | — | ❌ в Chrome нет ни API, ни сокетов: нужен внешний движок |
| Полноценный VPN (весь системный трафик) | — | ❌ расширение влияет только на Chrome |

Почему протоколы из второго блока не поддерживаются: им нужен собственный транспорт (мультиплексирование,
обфускация, TLS-мимикрия, UDP relay, шифры). У расширения нет raw-socket, нет UDP, а `chrome.proxy`
умеет ровно `http/https/socks4/socks5/quic` и **прокси-протокол**, а не произвольный VPN-протокол.
Поэтому расширение:

- распознаёт такие строки в подписке (`vless://`, `vmess://`, `hysteria2://`, `tuic://`, `ss://`…);
- **не притворяется**, что импортировало их;
- показывает их количество в предупреждении и в диагностике (`N без поддержки`);
- даёт работать с теми серверами той же подписки, которые Chrome реально может использовать.

Архитектура расширяемая: новый **диалект подписки** — это один файл, реализующий `DialectAdapter`
(`src/core/dialects/`), новый **транспорт** — это отображение в `chrome.proxy.ProxyConfig`
(`src/core/proxy-config.ts`). Ядро, UI и хранилище об этом ничего не знают.

---

## 2. Как проверяется «настоящее» подключение

Состояние `connected` выставляется только после цепочки проверок (`src/background/connection.ts`):

| Шаг | Что проверяется | Как |
|---|---|---|
| `capability` | `chrome.proxy` существует | feature-detect |
| `apply` | настройка принята | `chrome.proxy.settings.set({mode:'fixed_servers', …})` |
| `settings` | Chrome реально применил её | `settings.get()` → `mode`, `singleProxy{host,port,scheme}`, `levelOfControl === controlled_by_this_extension` |
| `probe` | через прокси **реально проходит HTTPS-запрос** | `fetch('https://www.gstatic.com/generate_204')` с таймаутом; мёртвый прокси → ошибка, Chrome не делает тихий fallback для fixed-прокси |
| `external` (опционально) | IP выхода изменился | IP до прокси (`api.ipify.org`) сравнивается с IP после прокси |

При провале **любого** шага прокси снимается (`chrome.proxy.settings.clear`), статус — `Disconnected` +
точная причина (`прокси недоступен`, `требует авторизацию`, `таймаут`, `политика устройства`…).
Раз в 5 минут идущий сеанс перепроверяется; если прокси умер или его перехватило другое расширение —
статус сбрасывается, а не остаётся «Connected» навсегда.

---

## 3. Поддерживаемые форматы подписок

Определение формата автоматическое (по содержимому, не по URL):

| Формат | Что понимает |
|---|---|
| **URI-список** (plain/base64, в т.ч. url-safe без padding) | `http://`, `https://`, `socks5://`, `socks4://`, `socks://` |
| **Clash / mihomo YAML** | `proxies:` — block и flow стиль, комментарии, кавычки, IPv6 |
| **JSON** | плоский массив, `{proxies:[]}`, `{servers:[]}`, sing-box `{outbounds:[{type,server,server_port}]}`, v2rayN `{outbounds:[{protocol,settings:{servers:[]}}]}` |

Понимаются имена `#🇳🇱 NL · Amsterdam`, группа из имени, query-параметры (`?sni=`), base64-userinfo
(Xray-стиль). Строки с неподдерживаемыми протоколами считаются, а не игнорируются молча.

**Ограничения по авторизации:** для `socks5://user:pass@host:port` расширение помечает сервер как
`auth ≠ Chrome` и не даёт включить: Chrome не умеет отвечать на SOCKS5-аутентификацию через
`onAuthRequired`. Для `http(s)://user:pass@host:port` авторизация работает (пароль хранится локально,
по умолчанию — в `chrome.storage.local`, при выключенной опции — только в `chrome.storage.session` в RAM).

---

## 4. UI

Popup 380×600, тёмная тема, центральный «power dial» с анимациями:

- `Disconnected / Connecting / Connected` + реальная причина ошибки;
- большая кнопка подключения (и `Disconnect` в подключённом состоянии);
- поле ссылки + `Import`, тост-уведомления;
- список серверов с флагами, типом (HTTP/HTTPS/SOCKS5), кнопкой перепроверки;
- шторка «Диагностика»: пошаговый отчёт проверок, маршрут `Chrome → SOCKS5 host:port → Internet → IP`,
  метаданные импорта, настройки (внешний IP-чек, хранение паролей, bypass list), окружение.

Все элементы — ванильный DOM, без сторонних библиотек и без удалённых ресурсов (CSP MV3-friendly).
Учитывается `prefers-reduced-motion`.

---

## 5. Структура проекта

```
manifest.json                  MV3-манифест (минимальные permissions)
package.json / tsconfig.json   сборка и типы
build.mjs                      esbuild → dist/ (service worker + popup + assets)
icons/                         иконки 16/32/48/128 (генерируются локально)
src/
  shared/
    types.ts                   общие типы (AppState, ConnectionState, StoredServer…)
    util.ts                    base64, host:port, sha-256, timeout, redaction
    messages.ts                типизированный канал popup ↔ worker
  core/                        чистые функции, без chrome.* — тестируются в Node
    uri.ts                     парсер scheme://user:pass@host:port#name
    link.ts                    классификация вставленной ссылки, origin-паттерны
    settings.ts                дефолты, валидация, проекция без секретов
    filters.ts                 include/exclude фильтры импорта
    proxy-config.ts            ProxyServer → chrome.proxy.ProxyConfig
    dialects/
      index.ts                 реестр диалектов + автодетект
      lines.ts                 URI-список / base64
      clash-yaml.ts            мини-YAML-ридер только для proxies:
      clash.ts                 Clash-диалект
      json.ts                  JSON-диалекты
  background/
    service-worker.ts          единственный писатель прокси-состояния, сообщения, события
    connection.ts              apply → verify → probe → rollback
    probe.ts                   проверки 204-endpoint и внешнего IP
    credentials.ts             ответы на proxy-auth challenges (только свой endpoint)
    fetch-subscription.ts      загрузка подписки: лимиты, редиректы, таймауты
    import.ts                  текст/URL → валидированный список серверов
    storage.ts                 storage.local/session: настройки, серверы, auth-map
    notices.ts                 одноразовые уведомления
  popup/
    popup.html / popup.css / popup.ts
tests/
  uri.test.ts                  парсер URI-строк
  dialects.test.ts             base64 / Clash YAML / JSON
  security.test.ts             валидация ссылок, настроек, фильтры, редакция URL
  connection.test.ts           сопоставление конфига, тексты ошибок
  ui-smoke.test.ts             рендер dist/popup в jsdom: фазы, XSS-имена, шторка
scripts/                       иконки, preview, упаковка
```

---

## 6. Установка в Chrome

```bash
npm install
npm run build        # → dist/
```

1. Откройте `chrome://extensions`.
2. Включите **Developer mode** (справа сверху).
3. **Load unpacked** → выберите папку **`dist/`** (не корень репозитория).
4. Иконка Veil появится на панели. При первом импорте Chrome один раз спросит доступ к домену подписки —
   это нормально: расширение запрашивает **только origin вставленной ссылки**, а не «все сайты».

Требуется Chrome/Chromium 110+ (desktop). В Chrome для Android расширения с `chrome.proxy` не работают.

### Быстрый старт

1. Вставьте ссылку подписки (обычно `https://…/sub/TOKEN` или `https://…/api/v1/client/subscribe?token=…`).
2. `Import` → появятся серверы, которые Chrome реально может использовать.
3. Выберите сервер → `Подключить` → дождитесь `Connected` (кнопка станет `Disconnect`).
4. Шторка «Диагностика» покажет, что именно проверено.

---

## 7. Команды

| Команда | Что делает |
|---|---|
| `npm run build` | сборка в `dist/` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | unit-тесты парсеров/безопасности + DOM-smoke реального popup-бандла в jsdom (43 теста) |
| `npm run icons` | перегенерировать иконки (без ImageMagick) |
| `npm run preview` | собрать автономный preview popup в `preview/` |
| `npm run serve` | отдать preview на `http://localhost:4173` (порт можно переопределить `PORT=…`) |
| `npm run package` | `dist/` + `veil-1.0.0.zip` для Chrome Web Store |

Preview-страница запускает **реальный popup-код** с мок-слоем Chrome API и демо-данными:
`?state=disconnected|connecting|connected|error`. В `dist/` мок не попадает.

---

## 8. Безопасность и приватность

- **Никаких серверов и телеметрии.** Сетевых запросов ровно два типа: загрузка подписки (по вашей ссылке)
  и проверка `gstatic.com/generate_204` (+ `api.ipify.org`, отключаемо). Ни один запрос не содержит
  данных подписки, токенов или идентификаторов.
- **URL подписки не хранится**: только origin, первые 4 символа токена и sha-256-фингерпринт (12 hex).
  В консоль и в отчёты полный URL не попадает (`redactUrl`).
- **Секреты отделены от отображаемых данных**: серверы хранятся без паролей, пароли — в отдельной
  auth-map (`storage.local`, либо `storage.session` при выключенном «remember»). Popup получает
  проекцию `ProxyServer` без `auth`.
- **Проверка импортируемых данных**: лимит 2 МБ и 15 с на загрузку, максимум 3 редиректа (без
  https→http), HTML-страница распознаётся и не парсится, имена очищаются от control-символов и
  ограничены 80 символами, URL-строк в конфиге не более 5000.
- **Ответ на auth-challenge** отдаётся только для `details.isProxy` и только если `challenger`
  совпадает с текущим прокси-эндпоинтом; иначе Chrome показывает свой диалог.
- **Permissions минимальны**: `proxy, storage, alarms, webRequest, webRequestAuthProvider`;
  хосты подписки запрашиваются по одному в момент импорта.

---

## 9. Ограничения, о которых нужно знать

1. **Только трафик Chrome.** Системные приложения, другие браузеры и DNS ОС не затрагиваются.
2. **Только HTTP/HTTPS/SOCKS4/SOCKS5.** Остальные протоколы подписки видны в списке импорта как
   «без поддержки», но не подключаются.
3. **SOCKS5 + логин/пароль** невозможен средствами Chrome (ограничение `chrome.proxy`), сервер помечается.
4. **DNS** при HTTP-прокси разрешается прокси-сервером (CONNECT по имени хоста), при SOCKS5 — как решит
   прокси; расширение не подменяет DNS.
5. **`Disconnect`** возвращает `chrome.proxy.settings.clear()` — Chrome снова использует системные
   настройки (включая возможный корпоративный прокси), ничего не «изобретая».
6. **Другие расширения/политики** могут владеть прокси-настройкой; тогда подключение честно упадёт
   с `Прокси в этом Chrome не контролируется расширениями/другим расширением`.
7. **Подписки без HTTP/SOCKS-серверов** (типичный Happ/Incy VLESS-набор) импортируются как 0 серверов:
   это ожидаемо, расширение объяснит причину и предложит использовать подписку с HTTP/SOCKS-прокси.

---

## 10. Лицензия

MIT. Код без сторонних runtime-зависимостей (dev-зависимости: esbuild, typescript, типы).
