import { describe, expect, it, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import { runInNewContext } from 'node:vm'

const ROOT = path.resolve(__dirname, '..')

describe('PWA startup reliability', () => {
  it('starts installed app directly on the practice route', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf-8')
    )

    expect(manifest.start_url).toBe('/practice')
    expect(manifest.shortcuts.map((shortcut: { url: string }) => shortcut.url)).toEqual([
      '/practice',
      '/practice?tab=journal',
    ])
  })

  it('falls back to a coherent cached app shell when navigation stalls', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf-8')

    expect(sw).not.toMatch(/CACHE_NAME\s*=.*Date\.now\(\)/)
    expect(sw).toContain("request.mode === 'navigate'")
    expect(sw).toContain('entryNavigation(event, path)')
    expect(sw).toContain('NAVIGATION_TIMEOUT_MS = 4000')
    expect(sw).toContain("url.pathname.startsWith('/_next/static/')")
    expect(sw).toContain("match(request, { ignoreSearch: true })")
    expect(sw).toContain("'navigation_cache_fallback'")
    expect(sw).toContain("'navigation_network_success'")
    expect(sw).toContain("'next_static_cache_hit'")
    expect(sw).toContain("'next_static_network_failed'")
    expect(sw).toContain('url.origin !== self.location.origin')
    expect(sw).toContain("request.method !== 'GET'")
    expect(sw.indexOf('url.origin !== self.location.origin')).toBeLessThan(
      sw.indexOf('event.respondWith(path')
    )
    expect(sw.indexOf("request.method !== 'GET'")).toBeLessThan(
      sw.indexOf('event.respondWith(path')
    )
  })

  it('serves a verified entry without waiting, keeping it until an update is complete', async () => {
    const handlers: Record<string, (event: any) => void> = {}
    const entries = new Map<string, Response>()
    const cache = {
      match: async (key: string) => entries.get(key)?.clone(),
      put: async (key: string, value: Response) => { entries.set(key, value) },
    }
    const network = vi.fn()
    runInNewContext(fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf-8'), {
      self: {
        location: new URL('https://example.org/'),
        addEventListener: (name: string, handler: (event: any) => void) => { handlers[name] = handler },
      },
      URL, fetch: (url: string) => url.startsWith('/fonts/') ? Promise.resolve(new Response('woff')) : network(url),
      caches: { open: async () => cache, match: cache.match },
      setTimeout, clearTimeout,
    })
    const html = (version: string) => new Response(
      `<html><meta name="ashtanga-shell" content="1"><script src="/_next/static/${version}.js"></script></html>`,
      { headers: { 'content-type': 'text/html' } }
    )
    const pending: Promise<unknown>[] = []
    const waitUntil = (task: Promise<unknown>) => pending.push(task)
    const visit = (path: string) => {
      let result: Promise<Response> | undefined
      handlers.fetch({
        request: { url: 'https://example.org' + path, mode: 'navigate', method: 'GET' },
        waitUntil,
        respondWith: (task: Promise<Response>) => { result = task },
      })
      return result
    }
    network.mockResolvedValueOnce(html('old')).mockResolvedValueOnce(new Response('js'))
    handlers.message({ data: { type: 'warm-entry' }, source: { url: 'https://example.org/practice' }, waitUntil })
    await Promise.all(pending)
    expect([...entries.keys()].some(key => key.endsWith('.woff'))).toBe(true)

    let finish!: (value: Response) => void
    network.mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve }))
      .mockResolvedValueOnce(new Response('missing', { status: 404 }))
    expect(await (await visit('/practice?tab=journal'))?.text()).toContain('old.js')
    finish(html('broken'))
    await Promise.all(pending)
    expect(await entries.get('/practice')?.clone().text()).toContain('old.js')

    network.mockResolvedValueOnce(html('next')).mockResolvedValueOnce(new Response('js'))
    expect(await (await visit('/practice'))?.text()).toContain('old.js')
    await Promise.all(pending)
    expect(await entries.get('/practice')?.text()).toContain('next.js')
    expect(visit('/api/stats/today')).toBeUndefined()
    expect(visit('/audio/guide.m4a')).toBeUndefined()
  })

  it('uses document navigation from the landing page so the PWA fallback can recover', () => {
    const landing = fs.readFileSync(path.join(ROOT, 'app/page.tsx'), 'utf-8')

    expect(landing).toContain("window.location.replace('/practice')")
    expect(landing).not.toContain("router.prefetch('/practice')")
    expect(landing).not.toContain('useRouter')
    expect(landing).toContain("'landing_auto_navigation'")
    expect(landing).toContain("'landing_manual_navigation'")
  })

  it('service worker registration bypasses HTTP cache when checking sw.js', () => {
    const register = fs.readFileSync(
      path.join(ROOT, 'components/ServiceWorkerRegister.tsx'),
      'utf-8'
    )

    expect(register).toContain("updateViaCache: 'none'")
    expect(register).toContain('registration.update()')
    expect(register).toContain('service_worker_registered')
    expect(register).toContain('service_worker_registration_failed')
  })

  it('captures startup and resource failures before hydration', () => {
    const layout = fs.readFileSync(path.join(ROOT, 'app/layout.tsx'), 'utf-8')
    const diagnostics = fs.readFileSync(
      path.join(ROOT, 'components/RuntimeDiagnosticsScript.tsx'),
      'utf-8'
    )
    const ready = fs.readFileSync(
      path.join(ROOT, 'components/RuntimeDiagnosticsReady.tsx'),
      'utf-8'
    )

    expect(layout).toContain('<RuntimeDiagnosticsScript />')
    expect(diagnostics).toContain('strategy="beforeInteractive"')
    expect(diagnostics).toContain("'resource_error'")
    expect(diagnostics).toContain("'runtime_error'")
    expect(diagnostics).toContain("'unhandled_rejection'")
    expect(diagnostics).toContain("'previous_session_incomplete'")
    expect(diagnostics).toContain("message.source !== 'ashtanga-service-worker'")
    expect(ready).toContain('__ashtangaRuntimeReady')
  })
})
