/* Service worker da Geladeira 27. Só cuida deste caminho e só apaga caches próprios. */
const PREFIXO = 'geladeira27-'
const CACHE = `${PREFIXO}__VERSAO__`
const ARQUIVOS = '__ARQUIVOS__'
const RAIZ = new URL(self.registration.scope)

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(['./', ...ARQUIVOS].map((a) => new Request(new URL(a, RAIZ), { cache: 'reload' })))),
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const nome of await caches.keys()) {
        if (nome.startsWith(PREFIXO) && nome !== CACHE) await caches.delete(nome)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (e) => {
  if (e.data === 'ATUALIZAR') self.skipWaiting()
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  // A API do GitHub e os outros apps do domínio passam direto, sem cache.
  if (e.request.method !== 'GET' || url.origin !== RAIZ.origin || !url.pathname.startsWith(RAIZ.pathname)) return
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      // ignoreVary: com "Vary: Origin", o navegador não reconheceria os próprios arquivos offline.
      const op = { ignoreSearch: true, ignoreVary: true }
      const achado = await cache.match(e.request.mode === 'navigate' ? RAIZ.href : e.request, op)
      return achado ?? fetch(e.request)
    })(),
  )
})
