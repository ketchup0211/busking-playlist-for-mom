/* 인터넷이 되면 최신 파일을, 안 되면 저장해 둔 파일을 보여준다. */
const CACHE = 'busking-v5';
const FILES = ['./', 'css/style.css', 'js/recommend.js', 'js/keep.js', 'js/app.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('busking-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
async function respond(request) {
  const cache = await caches.open(CACHE);
  const saved = () => cache.match(request, { ignoreSearch: true });
  const network = fetch(request).then((res) => {
    if (res.ok) cache.put(request, res.clone());
    return res;
  });
  network.catch(() => {});
  // 야외에서 신호가 약할 때 오래 기다리지 않도록 2.5초 뒤에는 저장해 둔 파일 사용
  const slow = new Promise((r) => setTimeout(r, 2500)).then(saved).then((hit) => hit || network);
  return Promise.race([network, slow]).catch(async () => (await saved()) || (await cache.match('./')) || Response.error());
}
self.addEventListener('fetch', (e) => {
  if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(respond(e.request));
});
