// 旧ルートスコープに登録された Service Worker を安全に自己解除するためのワーカー
// ※ /practice/ や /tournament/ のキャッシュは削除しない
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    self.registration
      .unregister()
      .then(() => self.clients.matchAll())
      .then((clients) => {
        clients.forEach((client) => {
          if (client && 'navigate' in client && client.url) {
            // ナビゲーション強制は行わず静かに解除を完了する
          }
        });
      })
      .catch(() => undefined)
  );
});
