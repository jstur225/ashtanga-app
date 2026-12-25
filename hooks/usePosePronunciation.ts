import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { Pose } from '@/lib/pose-data'
import { getPosePronunciation } from '@/lib/pose-pronunciation'

type PlaybackState = 'idle' | 'loading' | 'slow' | 'playing'

export function usePosePronunciation(pose: Pose | null) {
  const src = pose && getPosePronunciation(pose)
  const [state, setState] = useState<PlaybackState>('idle')
  const player = useRef<HTMLAudioElement | null>(null)
  const pending = useRef<{ hint: number, timeout: number } | null>(null)

  const clearPending = useCallback(() => {
    if (!pending.current) return
    window.clearTimeout(pending.current.hint)
    window.clearTimeout(pending.current.timeout)
    pending.current = null
  }, [])

  const stop = useCallback(() => {
    clearPending()
    const audio = player.current
    player.current = null
    if (audio) {
      audio.onended = null
      audio.onerror = null
      if (!audio.paused) audio.pause()
      if (audio.networkState === HTMLMediaElement.NETWORK_LOADING) {
        audio.removeAttribute('src')
        audio.load()
      }
    }
    setState('idle')
  }, [clearPending])

  useEffect(() => {
    if (!src) return
    // 只预加载当前详情。翻到共用录音的另一式也要停止上一式的播放。
    player.current = new Audio(src)
    player.current.preload = 'auto'
    const onVisibilityChange = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', stop)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [pose, src, stop])

  const play = async () => {
    if (!src) {
      toast('这个体式的发音还未收录')
      return
    }
    if (pending.current) return
    // 预加载失败时不打扰只看图文的用户，点击后再试。
    if (!player.current || player.current.error) player.current = new Audio(src)
    const audio = player.current
    const fail = () => {
      if (player.current !== audio) return
      stop()
      toast('发音播放失败，请重试')
    }
    audio.onerror = fail
    audio.onended = () => {
      if (player.current === audio) setState('idle')
    }
    setState('loading')
    pending.current = {
      hint: window.setTimeout(() => setState('slow'), 600),
      timeout: window.setTimeout(fail, 8000),
    }
    try {
      if (audio.currentTime > 0) audio.currentTime = 0
      await audio.play()
      if (player.current !== audio) return
      clearPending()
      setState('playing')
    } catch {
      fail()
    }
  }

  return { play, state, loading: state === 'loading' || state === 'slow' }
}
