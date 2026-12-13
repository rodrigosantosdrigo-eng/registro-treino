const CACHE_NAME = 'registro-treino-v5';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg'
];

// Quanto tempo esperar pela cópia guardada ou pela internet antes de desistir dela.
const CACHE_WAIT_MS = 2000;
const NETWORK_WAIT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Só apaga caches antigos do próprio service worker. O histórico de treinos
  // fica no localStorage e não é tocado aqui.
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(undefined), ms))
  ]);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;

  const isPage = req.mode === 'navigate';

  // Busca a versão nova em segundo plano e guarda para a próxima abertura.
  let saving = Promise.resolve();
  const network = fetch(req).then((res) => {
    if (res && res.ok) {
      const copy = res.clone();
      saving = caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
    }
    return res;
  });
  event.waitUntil(network.then(() => saving, () => {}).catch(() => {}));

  event.respondWith((async () => {
    // 1. Cópia guardada, se aparecer rápido.
    const cached = await withTimeout(
      caches.match(req, { ignoreSearch: isPage }).catch(() => undefined),
      CACHE_WAIT_MS
    );
    if (cached) return cached;

    // 2. Internet, com limite de tempo para a tela de abertura não ficar presa.
    const fromNetwork = await withTimeout(network.catch(() => undefined), NETWORK_WAIT_MS);
    if (fromNetwork) return fromNetwork;

    // 3. Para a página, qualquer cópia guardada do app; se não houver, espera a internet.
    if (isPage) {
      const page = await caches.match('./index.html').catch(() => undefined);
      if (page) return page;
    }
    try {
      return await network;
    } catch (e) {
      return Response.error();
    }
  })());
});
