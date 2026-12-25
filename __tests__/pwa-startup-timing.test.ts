import { afterEach, describe, expect, it, vi } from 'vitest'
import { measureDashboardStartup, readStartupSamples } from '@/lib/pwa-startup'

function setup(type = 'navigate', standalone = true) {
  vi.useFakeTimers()
  vi.stubGlobal('navigator', { standalone })
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
    { type, name: 'https://example.org/practice' } as PerformanceNavigationTiming,
  ])
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => window.setTimeout(fn, 16))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id))
}

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('PWA startup measurement', () => {
  it('measures after the controls have had a chance to paint, retaining five samples locally', () => {
    setup()
    for (let i = 0; i < 7; i++) {
      const cancel = measureDashboardStartup()
      vi.advanceTimersByTime(16)
      expect(readStartupSamples().length).toBe(Math.min(i, 5))
      vi.advanceTimersByTime(16)
      cancel?.()
    }
    expect(readStartupSamples().map(item => item.elapsedMs)).toEqual([224, 192, 160, 128, 96])
  })

  it.each([['reload', true], ['back_forward', true], ['navigate', false]] as const)(
    'skips %s when standalone=%s', (type, standalone) => {
      setup(type, standalone)
      expect(measureDashboardStartup()).toBeUndefined()
      vi.advanceTimersByTime(48)
      expect(readStartupSamples()).toEqual([])
    }
  )

  it('discards a start interrupted by a visibility change', () => {
    setup()
    measureDashboardStartup()
    vi.advanceTimersByTime(16)
    document.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(16)
    expect(readStartupSamples()).toEqual([])
  })
})
