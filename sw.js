/* Service Worker: ưu tiên mạng (Network-First) để luôn nhận bản mới ngay khi có 4G; mất mạng mới dùng cache. */
const CACHE = 'nihon-v1.3.0';
const SHELL = [
  './', './index.html', './manifest.json', './css/style.css',
  './js/sync.js', './js/srs.js', './js/audio-speech.js', './js/ai-coach.js', './js/app.js', './js/grammar-practice.js', './js/podcast.js', './js/minna-vocab.js', './js/jlpt-mock.js',
  './data/ja-kana.json', './data/ja-phrases.json', './data/ja-vocab.json', './data/ja-minna-vocab.json', './data/ja-grammar.json', './data/ja-particles.json', './data/en-real.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && !k.startsWith('kiki-tts')).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // AI / GitHub API: không cache

  e.respondWith(
    caches.open(CACHE).then(async cache => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req, { cache: 'no-cache' })
        .then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; })
        .catch(() => null);
      if (cached) e.waitUntil(network);
      const fast = await Promise.race([
        network,
        new Promise(r => setTimeout(() => r(null), cached ? 4000 : 10000))
      ]);
      if (fast) return fast;
      if (cached) return cached;
      if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
      return Response.error();
    })
  );
});
