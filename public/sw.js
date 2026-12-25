const STATIC_CACHE_NAME = 'ashtanga-static-v2'
const PAGE_CACHE_NAME = 'ashtanga-pages-v1'
const SHELL_CACHE_NAME = 'ashtanga-shells-v1'
const NAVIGATION_TIMEOUT_MS = 4000
const SERVICE_WORKER_VERSION = 'pwa-fast-start-v2'
const reportedStaticCacheHits = new Set()
const refreshes = new Map()
const UI_FONT = '/fonts/ashtanga-noto-serif-sc-ui-v2.woff'
const STATIC_ASSETS = [
  '/icon.png',
  '/apple-icon.png',
  '/manifest.json',
]

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches.open(STATIC_CACHE_NAME).then((cache) =>
      Promise.allSettled(STATIC_ASSETS.map((asset) => cache.add(asset)))
    )
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await clients.claim()

      const cacheNames = await caches.keys()
      await Promise.all(
        cacheNames
          .filter(
            (cacheName) =>
              cacheName.startsWith('ashtanga-') &&
              cacheName !== STATIC_CACHE_NAME &&
              cacheName !== PAGE_CACHE_NAME &&
              cacheName !== SHELL_CACHE_NAME
          )
          .map((cacheName) => caches.delete(cacheName))
      )

      const controlledClients = await clients.matchAll({ type: 'window' })
      controlledClients.forEach((client) => {
        client.postMessage({
          source: 'ashtanga-service-worker',
          type: 'service_worker_activated',
          details: {
            version: SERVICE_WORKER_VERSION,
            staticCache: STATIC_CACHE_NAME,
            pageCache: PAGE_CACHE_NAME,
          },
        })
      })
    })()
  )
})

// Only the public, static entry pages can be served before checking the network.
// The tab shortcut is interpreted by the client using the original address.
function shellPath(url) {
  if (url.origin !== self.location.origin) return null
  if (url.pathname === '/' && !url.search) return '/'
  if (url.pathname === '/practice' &&
      (!url.search || /^\?tab=(practice|journal|poses|stats)$/.test(url.search))) return '/practice'
  return null
}

// Registration happens after the first navigation. Seed that visit too.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'warm-entry' || !event.source?.url) return
  const path = shellPath(new URL(event.source.url))
  if (!path) return
  event.waitUntil(refreshShell(path).catch(() => {}))
  // The first CSS font request may predate worker activation. Do not delay
  // install or publishing the shell if the optional typeface is unavailable.
  event.waitUntil(caches.open(STATIC_CACHE_NAME).then(async (cache) => {
    if (await cache.match(UI_FONT)) return
    const font = await fetch(UI_FONT, { cache: 'force-cache' })
    if (font.ok && !font.redirected && !isHtml(font)) await cache.put(UI_FONT, font)
  }).catch(() => {}))
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  // 跨域 OSS 资源直接交给浏览器，避免 Service Worker 参与图片 PUT 请求体转发。
  if (url.origin !== self.location.origin) {
    return
  }

  if (request.method !== 'GET') {
    return
  }

  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/audio/')) return

  if (request.mode === 'navigate' || request.destination === 'document') {
    const path = shellPath(url)
    event.respondWith(path ? entryNavigation(event, path) : networkFirstNavigation(event))
    return
  }

  // Next.js 的带哈希脚本和字体是不可变资源，缓存后可避免弱网重复下载或 chunk 加载失败。
  if (url.pathname === UI_FONT || STATIC_ASSETS.includes(url.pathname) || url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.match(request).catch(() => undefined).then((cached) => {
        if (cached) {
          reportStaticCacheHit(event.clientId, url.pathname)
          return cached
        }

        return fetch(request).then((response) => {
          if (response.status === 200 && !response.redirected && !isHtml(response)) {
            const responseToCache = response.clone()
            event.waitUntil(caches.open(STATIC_CACHE_NAME)
              .then((cache) => cache.put(request, responseToCache)).catch(() => {}))
          }
          return response
        }).catch((error) => {
          notifyClient(event.clientId, 'next_static_network_failed', {
            path: url.pathname,
            message: error instanceof Error ? error.message : String(error),
          })
          throw error
        })
      })
    )
  }
})

function isHtml(response) {
  return /^text\/html\b/i.test(response.headers.get('content-type') || '')
}

async function entryNavigation(event, path) {
  const cached = await caches.match(path, { cacheName: SHELL_CACHE_NAME }).catch(() => undefined)
  if (cached) {
    event.waitUntil(refreshShell(path).catch(() => {}))
    void notifyClient(event.resultingClientId, 'navigation_cache_hit', { path })
    return cached
  }

  // During migration keep the old worker's offline and timeout fallback.
  return networkFirstNavigation(event, path)
}

function refreshShell(path) {
  if (!refreshes.has(path)) {
    const task = fetch(path, { cache: 'no-cache', headers: { Accept: 'text/html' } })
      .then((response) => storeShell(path, response))
      .finally(() => refreshes.delete(path))
    refreshes.set(path, task)
  }
  return refreshes.get(path)
}

async function storeShell(path, response) {
  if (response.status !== 200 || response.redirected || !isHtml(response) ||
      /private|no-store/i.test(response.headers.get('cache-control') || '')) return

  const html = await response.clone().text()
  if (!html.includes('name="ashtanga-shell"') || !html.includes('</html>')) return
  // Match the actual Next script and stylesheet URLs, including deployment IDs.
  const assets = new Set()
  for (const match of html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="(\/_next\/static\/[^"]+\.(?:js|css)(?:\?[^"]*)?)"/gi)) {
    assets.add(match[1].replaceAll('&amp;', '&'))
  }
  if (![...assets].some((url) => /\.js(?:\?|$)/.test(url))) return
  const files = await caches.open(STATIC_CACHE_NAME)
  await Promise.all([...assets].map(async (url) => {
    if (await files.match(url)) return
    const asset = await fetch(url)
    if (asset.status !== 200 || asset.redirected || isHtml(asset)) throw new Error('Incomplete shell')
    await files.put(url, asset)
  }))
  // Commit HTML last. A partial download must not replace the working version.
  const shells = await caches.open(SHELL_CACHE_NAME)
  await shells.put(path, response)
}

async function networkFirstNavigation(event, path) {
  const { request, clientId } = event
  const startedAt = Date.now()
  const cache = await caches.open(PAGE_CACHE_NAME).catch(() => undefined)
  const cached = await cache?.match(request, { ignoreSearch: true }).catch(() => undefined)
  const networkRequest = fetch(request).then((response) => {
    if (path) {
      return { response, saved: storeShell(path, response.clone()) }
    }
    const saved = cache && response.status === 200 ? cache.put(request, response.clone()) : undefined
    return { response, saved }
  })
  event.waitUntil(networkRequest.then(({ saved }) => saved).catch(() => {}))
  const navigation = networkRequest.then(({ response }) => {
    notifyClient(clientId, 'navigation_network_success', {
      path: new URL(request.url).pathname,
      elapsedMs: Date.now() - startedAt,
      status: response.status,
      cachedForFallback: response.status === 200,
    })
    return response
  })

  if (!cached) {
    return navigation
  }

  return new Promise((resolve) => {
    let settled = false
    const timeoutId = setTimeout(() => {
      settled = true
      notifyClient(clientId, 'navigation_cache_fallback', {
        path: new URL(request.url).pathname,
        elapsedMs: Date.now() - startedAt,
        reason: 'timeout',
      })
      resolve(cached)
    }, NAVIGATION_TIMEOUT_MS)

    navigation.then((response) => {
      if (settled) return
      settled = true
      clearTimeout(timeoutId)
      resolve(response)
    }).catch((error) => {
      if (settled) return
      settled = true
      clearTimeout(timeoutId)
      notifyClient(clientId, 'navigation_cache_fallback', {
        path: new URL(request.url).pathname,
        elapsedMs: Date.now() - startedAt,
        reason: 'network_error',
        message: error instanceof Error ? error.message : String(error),
      })
      resolve(cached)
    })
  })
}

function reportStaticCacheHit(clientId, path) {
  if (reportedStaticCacheHits.has(path) || reportedStaticCacheHits.size >= 10) return
  reportedStaticCacheHits.add(path)
  notifyClient(clientId, 'next_static_cache_hit', { path })
}

async function notifyClient(clientId, type, details) {
  if (!clientId) return
  const client = await clients.get(clientId)
  client?.postMessage({ source: 'ashtanga-service-worker', type, details })
}
