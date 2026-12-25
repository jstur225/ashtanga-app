'use client'

import { useEffect } from 'react'

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      // On first install or upgrade the previous navigation didn't run through
      // this worker. Seed the page after it takes control, without reloading.
      const warmEntry = () => navigator.serviceWorker.controller?.postMessage({ type: 'warm-entry' })
      navigator.serviceWorker.addEventListener('controllerchange', warmEntry)
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((registration) => {
          console.log('Service Worker 注册成功:', registration.scope)
          window.__ashtangaRuntimeDiagnostic?.('service_worker_registered', {
            scope: registration.scope,
            activeScript: registration.active?.scriptURL || null,
            waitingScript: registration.waiting?.scriptURL || null,
          })
          if (registration.active) void registration.update().catch(() => {})
        })
        .catch((error) => {
          console.log('Service Worker 注册失败:', error)
          window.__ashtangaRuntimeDiagnostic?.('service_worker_registration_failed', {
            message: error instanceof Error ? error.message : String(error),
          })
        })
      return () => navigator.serviceWorker.removeEventListener('controllerchange', warmEntry)
    }
  }, [])

  return null
}
