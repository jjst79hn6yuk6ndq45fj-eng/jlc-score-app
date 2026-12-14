// オフラインでも現場で開けるようにするための Service Worker
// 同一オリジン上で練習用(/)と大会用(/tournament/)が共存できるようスコープ別にキャッシュを分離
const IS_TOURNAMENT_SCOPE = self.registration.scope.includes('/tournament');
const SCOPE_KEY = IS_TOURNAMENT_SCOPE ? 'tournament' : 'practice';
const CACHE_NAME = `jlc-score-${SCOPE_KEY}-v19`;
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './manifest-practice.webmanifest',
  './manifest-tournament.webmanifest',
  './icon.svg',
  './icon-practice.svg',
  './icon-tournament.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const myPrefix = `jlc-score-${SCOPE_KEY}-`;
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter(
            (k) =>
              k !== CACHE_NAME &&
              (k.startsWith(myPrefix) || k.startsWith('jlc-score-cache-'))
          )
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // GAS同期等の外部API通信やGET以外はキャッシュしない
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 練習用スコープ(/)が大会用パス(/tournament/)のリクエストを横取りしないようにする
  if (
    !IS_TOURNAMENT_SCOPE &&
    (url.pathname.includes('/tournament/') || url.pathname.endsWith('/tournament'))
  ) {
    return;
  }

  // ネットワーク優先、オフライン時はキャッシュを返す
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => undefined);
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
