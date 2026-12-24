'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Download, Loader2, X } from 'lucide-react'
import { navigationGlass, selectedPracticeGlass } from '@/components/practice/glass-styles'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { buildReport, labels, localDate, pad, type Card, type Entry, type Report } from '@/lib/annual/report'
import { readYear } from '@/lib/annual/source'
import { getEffectiveOptionColor } from '@/lib/sync-utils'

type Props = {
  initialYear?: number
  owner?: string
  records: Entry[]
  options: { label: string; color_level?: number }[]
  isPro: boolean
  onClose: () => void
}
type Folder = { getFileHandle: (name: string, opts: { create: boolean }) => Promise<FileSystemFileHandle> }
type Picker = () => Promise<Folder>
type Page = { card: Card; url: string; blob: Blob }
type Renderer = typeof import('@/lib/annual/render').renderCard

const action =
  ' flex flex-1 items-center justify-center gap-2 rounded-full py-3.5 font-serif transition-transform active:scale-[0.98]'
const primary = selectedPracticeGlass + action
const secondary = navigationGlass + action
const retryButton = primary + ' mx-auto px-6'
const pageArrow =
  navigationGlass + ' grid size-8 place-items-center rounded-full transition-transform group-active:scale-95'

function Generating({ done = 0, total }: { done?: number; total?: number }) {
  return (
    <div role="status" className="m-auto flex flex-col items-center gap-4 text-sm">
      <Loader2 aria-hidden className="animate-spin text-primary" size={26} strokeWidth={1.5} />
      <p>正在生成年度回顾…</p>
      {total && (
        <div className="w-40 text-center">
          <div className="h-1 overflow-hidden rounded-full bg-primary/15">
            <div
              className="h-full rounded-full green-gradient-deep transition-[width]"
              style={{ width: (100 * done) / total + '%' }}
            />
          </div>
          <p className="mt-2 text-xs tabular-nums text-primary">
            {done} / {total}
          </p>
        </div>
      )}
    </div>
  )
}

export default function AnnualReport({ owner, records, options, isPro, initialYear, onClose }: Props) {
  const today = localDate()
  const latest = Number(today.slice(0, 4))
  const [year, setYear] = useState(initialYear ?? latest)
  const [attempt, retry] = useState(0)
  const [data, setData] = useState<{ report: Report | null; renderCard: Renderer } | { error: true }>()
  const [busy, setBusy] = useState(false)
  const source = useRef({ records, options, isPro })
  source.current = { records, options, isPro }
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setData(undefined)
    async function load() {
      // Show the dialog immediately and fetch the renderer alongside the records.
      const [rows, { renderCard }] = await Promise.all([
        owner ? readYear(owner, year, signal) : source.current.records,
        import('@/lib/annual/render'),
      ])
      if (signal.aborted) return
      const { options, isPro } = source.current
      const colors = new Map(options.map((o) => [o.label, getEffectiveOptionColor(options, o.label, isPro)]))
      setData({ report: buildReport(rows, year, today, owner, colors), renderCard })
    }
    load().catch(() => {
      if (!signal.aborted) setData({ error: true })
    })
    return () => controller.abort()
  }, [owner, year, attempt, today])
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="z-[120] flex h-[100dvh] w-full max-w-full flex-col gap-3 overflow-auto rounded-none border-0 bg-[#e8dcc6] bg-[url('/annual/paper.webp')] bg-cover bg-center px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-[max(12px,env(safe-area-inset-top))] font-serif text-[#2a4b3c] sm:h-[94dvh] sm:max-w-[520px] sm:rounded-3xl"
      >
        <div className="relative flex min-h-11 items-center justify-center">
          <div className="relative inline-flex min-h-11 items-center gap-1 rounded focus-within:outline-offset-2 has-[:focus-visible]:outline">
            <DialogTitle className="text-lg font-normal tracking-wide">{year}年度回顾</DialogTitle>
            {initialYear === undefined && (
              <>
                <ChevronDown size={15} aria-hidden />
                <select
                  aria-label="切换年份"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  value={year}
                  disabled={busy}
                  onChange={(e) => {
                    setData(undefined)
                    setYear(Number(e.target.value))
                  }}
                >
                  {Array.from({ length: latest - 1899 }, (_, i) => (
                    <option key={i} value={latest - i}>
                      {latest - i}年
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
          <button
            aria-label="关闭年度回顾"
            className="absolute right-0 grid size-11 place-items-center"
            disabled={busy}
            onClick={onClose}
          >
            <X size={21} strokeWidth={1.6} />
          </button>
        </div>
        <DialogDescription className="sr-only">使用左右按钮或滑动图片翻页。</DialogDescription>
        {!data ? (
          <Generating />
        ) : 'error' in data ? (
          <div className="m-auto space-y-4 text-center" role="alert">
            <p>没能载入年度回顾，请检查网络后重试。</p>
            <button className={retryButton} onClick={() => retry((a) => a + 1)}>
              重新读取
            </button>
          </div>
        ) : data.report ? (
          <Book key={year} report={data.report} renderCard={data.renderCard} busy={busy} setBusy={setBusy} />
        ) : (
          <p className="m-auto text-lg">{year} 年还没有练习记录</p>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Book({
  report,
  renderCard,
  busy,
  setBusy,
}: {
  report: Report
  renderCard: Renderer
  busy: boolean
  setBusy: (b: boolean) => void
}) {
  const { cards, year } = report
  const [index, setIndex] = useState(0)
  const [pages, setPages] = useState<Page[]>([])
  const [decoded, setDecoded] = useState<Set<Card>>(() => new Set())
  const [message, say] = useState('')
  const [failed, setFailed] = useState(false)
  const touch = useRef([0, 0])
  const live = useRef(false)
  const ready = !failed && decoded.size === cards.length

  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])

  useEffect(() => {
    if (failed) return
    const controller = new AbortController()
    const urls: string[] = []
    let next = 0
    async function worker() {
      while (!controller.signal.aborted && next < cards.length) {
        const position = next++
        const card = cards[position]
        const blob = await renderCard(report, card, controller.signal)
        if (controller.signal.aborted) return
        const url = URL.createObjectURL(blob)
        urls.push(url)
        setPages((previous) => {
          const updated = previous.slice()
          updated[position] = { card, url, blob }
          return updated
        })
      }
    }
    // Limit simultaneous 1080 × 1440 canvases on phones. Output order is fixed.
    Promise.all(Array.from({ length: Math.min(2, cards.length) }, worker)).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => {
      controller.abort()
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [cards, report, renderCard, failed])

  async function onLoaded(img: HTMLImageElement, card: Card) {
    try {
      await img.decode()
      if (img.isConnected) setDecoded((old) => new Set(old).add(card))
    } catch {
      if (img.isConnected) setFailed(true)
    }
  }

  function move(n: number) {
    if (!ready || busy) return
    say('')
    setIndex((i) => Math.min(cards.length - 1, Math.max(0, i + n)))
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.altKey || e.metaKey || e.ctrlKey || e.target instanceof HTMLSelectElement) return
      if (e.key === 'ArrowRight') move(1)
      if (e.key === 'ArrowLeft') move(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, ready, cards.length])

  async function save(all: boolean) {
    if (!ready || busy) return
    const items = all ? pages : [pages[index]]
    setBusy(true)
    say('')
    let folder: Folder | undefined
    try {
      const picker = (window as Window & { showDirectoryPicker?: Picker }).showDirectoryPicker
      if (all && picker) {
        try {
          folder = await picker.call(window)
        } catch (e) {
          if ((e as Error).name === 'AbortError') return
        }
      }
      const missing: number[] = []
      for (const [j, item] of items.entries()) {
        if (!live.current) return
        if (all) say('正在保存 ' + (j + 1) + ' / ' + items.length)
        const n = all ? j + 1 : index + 1
        const base = '熬汤日记-' + year + '-' + pad(n) + '-' + labels[item.card]
        try {
          if (folder) {
            const file = await folder.getFileHandle(base + '-' + Date.now() + '.png', { create: true })
            const stream = await file.createWritable()
            await stream.write(item.blob)
            await stream.close()
          } else {
            const link = document.createElement('a')
            link.download = base + '.png'
            link.href = item.url
            document.body.append(link)
            link.click()
            link.remove()
            if (all) await new Promise((resolve) => setTimeout(resolve, 250))
          }
        } catch {
          missing.push(n)
        }
      }
      if (!live.current) return
      if (missing.length) {
        setIndex(missing[0] - 1)
        say('第 ' + missing.join('、') + ' 张未保存，请重试')
      } else if (folder) say('已保存 ' + items.length + ' 张')
      else
        say(all ? '已请求下载 ' + items.length + ' 张，请允许多文件下载。' : '已请求下载，也可长按图片保存。')
    } finally {
      if (live.current) setBusy(false)
    }
  }

  if (failed)
    return (
      <div role="alert" className="m-auto space-y-4 text-center">
        <p>图片生成失败，请重试。</p>
        <button
          className={retryButton}
          onClick={() => {
            setPages([])
            setDecoded(new Set())
            setFailed(false)
          }}
        >
          重新生成
        </button>
      </div>
    )

  return (
    <>
      {!ready && <Generating done={decoded.size} total={cards.length} />}
      <div
        className={ready ? 'flex min-h-[180px] flex-1 items-center justify-center' : 'hidden'}
        onTouchStart={(e) => {
          touch.current = [e.touches[0].clientX, e.touches[0].clientY]
        }}
        onTouchEnd={(e) => {
          const t = e.changedTouches[0],
            dx = t.clientX - touch.current[0]
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(t.clientY - touch.current[1]))
            move(dx < 0 ? 1 : -1)
        }}
      >
        {pages.map(({ url, card }, i) => (
          <img
            key={url}
            hidden={!ready || i !== index}
            src={url}
            loading="eager"
            decoding="async"
            onLoad={(e) => onLoaded(e.currentTarget, card)}
            onError={() => setFailed(true)}
            alt={year + ' ' + labels[card]}
            className="aspect-[3/4] max-h-full max-w-full rounded-lg object-contain shadow-md"
            style={{ WebkitTouchCallout: 'default' }}
          />
        ))}
      </div>
      {ready && (
        <>
          {cards.length > 1 && (
            <div className="flex items-center justify-center gap-4">
              <button
                disabled={!index || busy}
                aria-label="上一张"
                className="group grid size-11 place-items-center disabled:opacity-35"
                onClick={() => move(-1)}
              >
                <span className={pageArrow}>
                  <ChevronLeft size={17} />
                </span>
              </button>
              <span aria-live="polite" className="min-w-32 text-center text-sm tabular-nums">
                {labels[cards[index]]}　{index + 1} / {cards.length}
              </span>
              <button
                disabled={index === cards.length - 1 || busy}
                aria-label="下一张"
                className="group grid size-11 place-items-center disabled:opacity-35"
                onClick={() => move(1)}
              >
                <span className={pageArrow}>
                  <ChevronRight size={17} />
                </span>
              </button>
            </div>
          )}
          {message && (
            <p role="status" className="text-center text-xs text-stone-600">
              {message}
            </p>
          )}
          <div className="mx-auto flex w-full max-w-sm justify-center gap-3 [&>button:disabled]:opacity-50">
            <button
              disabled={busy}
              className={cards.length > 1 ? secondary : primary}
              onClick={() => save(false)}
            >
              <Download size={16} aria-hidden />
              保存本张
            </button>
            {cards.length > 1 && (
              <button disabled={busy} className={primary} onClick={() => save(true)}>
                保存全部
              </button>
            )}
          </div>
        </>
      )}
    </>
  )
}
