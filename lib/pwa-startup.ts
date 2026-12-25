// Preview only. Keep raw timings on this device, separate from practice records.
const KEY = 'ashtanga_pwa_startup_v1'
type Sample = { at: number; elapsedMs: number }

export function readStartupSamples(): Sample[] {
  try {
    const items = JSON.parse(localStorage.getItem(KEY) || '[]')
    if (Array.isArray(items)) {
      return items.filter(item => Number.isFinite(item?.at) && Number.isFinite(item?.elapsedMs)).slice(0, 5)
    }
  } catch {}
  return []
}

export function isStandalone() {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
}

export function measureDashboardStartup() {
  if (!isStandalone() || document.hidden) return
  const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined
  if (nav && (nav.type !== 'navigate' || new URL(nav.name).pathname !== '/practice')) return

  // Two frames after the controls mount allow a paint. This excludes OS launch time.
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      if (document.hidden) return
      const sample = { at: Date.now(), elapsedMs: Math.round(performance.now()) }
      try {
        localStorage.setItem(KEY, JSON.stringify([sample, ...readStartupSamples()].slice(0, 5)))
      } catch {}
    })
  })
  const cancel = () => {
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange', cancel)
  }
  document.addEventListener('visibilitychange', cancel, { once: true })
  return cancel
}
