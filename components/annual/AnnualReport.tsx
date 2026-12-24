'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Download, Loader2, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
  buildReport,
  labels,
  localDate,
  pad,
  recommended,
  saveChoices,
  type Card,
  type Entry,
  type Report,
} from '@/lib/annual/report'
import { readYear } from '@/lib/annual/source'
import { renderCard } from '@/lib/annual/render'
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

const action =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full px-3 text-sm max-[390px]:px-2 max-[390px]:text-xs disabled:opacity-45'
const primary = action + ' bg-[#2a4b3c] text-white'
const quiet = action + ' bg-[#e8ede7] text-[#2a4b3c]'

export default function AnnualReport({ owner, records, options, isPro, initialYear, onClose }: Props) {
  const today = localDate(),
    latest = Number(today.slice(0, 4))
  const [year, setYear] = useState(initialYear ?? latest)
  const [attempt, retry] = useState(0)
  const [data, setData] = useState<{ report: Report | null } | { error: true }>()
  const [busy, setBusy] = useState(false)
  const source = useRef({ records, options, isPro })
  source.current = { records, options, isPro }
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setData(undefined)
    async function load() {
      const rows = owner ? await readYear(owner, year, signal) : source.current.records
      if (signal.aborted) return
      const { options, isPro } = source.current
      const colors = new Map(options.map((o) => [o.label, getEffectiveOptionColor(options, o.label, isPro)]))
      setData({ report: buildReport(rows, year, today, owner, colors) })
    }
    load().catch(() => {
      if (!signal.aborted) setData({ error: true })
    })
    return () => controller.abort()
  }, [owner, year, attempt, today])
  const change = (n: number) => {
    setData(undefined)
    setYear((y) => y + n)
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="z-[120] flex h-[100dvh] w-full max-w-full flex-col gap-3 overflow-auto rounded-none border-0 bg-[#faf8f2] px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-[max(16px,env(safe-area-inset-top))] font-serif text-[#2a4b3c] sm:h-[94dvh] sm:max-w-[520px] sm:rounded-3xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <button
              className="p-2"
              aria-label="上一年"
              disabled={busy || year <= 1900}
              onClick={() => change(-1)}
            >
              <ChevronLeft size={19} />
            </button>
            <div className="text-center">
              <DialogTitle className="text-lg font-normal">{year} 我的练习手账</DialogTitle>
              {owner && <p className="text-xs text-stone-500">仅含已同步的练习</p>}
            </div>
            <button
              aria-label="下一年"
              disabled={busy || year >= latest}
              onClick={() => change(1)}
              className="p-2 disabled:opacity-20"
            >
              <ChevronRight size={19} />
            </button>
          </div>
          <button aria-label="关闭手账" className="p-2" disabled={busy} onClick={onClose}>
            <X size={21} />
          </button>
        </div>
        <DialogDescription className="sr-only">
          使用方向键或左右滑动翻页，每张均可独立保存。
        </DialogDescription>
        {!data ? (
          <div className="m-auto" role="status">
            正在整理这一年的练习…
          </div>
        ) : 'error' in data ? (
          <div className="m-auto space-y-4 text-center">
            <p>没能读完整年的记录，请检查网络后重试。</p>
            <button className={quiet} onClick={() => retry((a) => a + 1)}>
              重新读取
            </button>
          </div>
        ) : data.report ? (
          <Book key={year} report={data.report} busy={busy} setBusy={setBusy} />
        ) : (
          <div className="m-auto space-y-3 text-center">
            <p className="text-xl">{year} 年还没有练习记录</p>
            <p className="text-sm text-stone-500">
              {owner ? '此处使用已同步的账号记录。' : '此处使用本机的游客记录。'}可以切换年份查看。
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

type Output = { url: string; blob: Blob }
function Book({
  report: r,
  busy,
  setBusy,
}: {
  report: Report
  busy: boolean
  setBusy: (b: boolean) => void
}) {
  const [index, setIndex] = useState(0),
    [multi, setMulti] = useState(false)
  const [chosen, choose] = useState<Card[]>([]),
    [message, say] = useState('')
  const [picture, show] = useState<{ card: Card; url?: string; error?: boolean }>()
  const [retry, again] = useState(0)
  const { cards } = r,
    card = cards[index],
    options = saveChoices(cards.length)
  const touch = useRef([0, 0]),
    live = useRef(false)
  const cache = useRef(new Map<Card, Promise<Output>>())
  const thumbBar = useRef<HTMLDivElement>(null)
  function get(key: Card) {
    if (!cache.current.has(key)) {
      const output = renderCard(r, key)
        .then((blob) => {
          if (!live.current) throw Error('已关闭')
          return { blob, url: URL.createObjectURL(blob) }
        })
        .catch((e) => {
          cache.current.delete(key)
          throw e
        })
      cache.current.set(key, output)
    }
    return cache.current.get(key)!
  }
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
      for (const value of cache.current.values())
        value.then((o) => URL.revokeObjectURL(o.url)).catch(() => {})
      cache.current.clear()
    }
  }, [])
  useEffect(() => {
    let active = true
    get(card)
      .then(({ url }) => {
        if (active) show({ card, url })
      })
      .catch(() => {
        if (active) show({ card, error: true })
      })
    thumbBar.current?.children[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    return () => {
      active = false
    }
  }, [index, card, retry])
  const move = (n: number) => {
    if (!busy) setIndex((i) => Math.min(cards.length - 1, Math.max(0, i + n)))
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.altKey || e.metaKey || e.ctrlKey) return
      if (e.key === 'ArrowRight') move(1)
      if (e.key === 'ArrowLeft') move(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, cards.length])
  const toggle = (key: Card) =>
    choose((old) => (old.includes(key) ? old.filter((c) => c !== key) : [...old, key]))
  const selected = cards.filter((c) => chosen.includes(c))
  const visible = picture?.card === card ? picture : undefined
  async function save(keys: Card[]) {
    if (busy || !keys.length) return
    setBusy(true)
    say('')
    let folder: Folder | undefined
    try {
      const picker = (window as Window & { showDirectoryPicker?: Picker }).showDirectoryPicker
      if (keys.length > 1 && picker) {
        try {
          folder = await picker.call(window)
        } catch (e) {
          if ((e as Error).name === 'AbortError') return
        }
      }
      const failed: Card[] = []
      for (const [j, key] of keys.entries()) {
        if (!live.current) return
        say('正在准备 ' + (j + 1) + ' / ' + keys.length)
        try {
          const item = await get(key)
          if (!live.current) return
          const name =
            '熬汤日记-' +
            r.year +
            '-' +
            pad(keys.length > 1 ? j + 1 : cards.indexOf(key) + 1) +
            '-' +
            labels[key] +
            '.png'
          if (folder) {
            // Keep prior exports intact when the user picks the same folder again.
            const unique = name.replace('.png', '-' + Date.now() + '.png')
            const file = await folder.getFileHandle(unique, { create: true })
            const stream = await file.createWritable()
            await stream.write(item.blob)
            await stream.close()
          } else {
            const link = document.createElement('a')
            link.download = name
            link.href = item.url
            document.body.append(link)
            link.click()
            link.remove()
            if (keys.length > 1) await new Promise((resolve) => setTimeout(resolve, 250))
          }
        } catch {
          failed.push(key)
        }
      }
      if (failed.length) {
        say('未保存 ' + failed.map((k) => labels[k]).join('、') + '，请重试')
        if (options.multiple) {
          setMulti(true)
          choose(failed)
        }
      } else
        say(
          folder
            ? '已保存 ' + keys.length + ' 张图片'
            : keys.length === 1
              ? '已请求下载。若没有下载，可以长按图片保存。'
              : '已请求下载 ' + keys.length + ' 张，请允许多文件下载并核对数量。',
        )
    } finally {
      if (live.current) setBusy(false)
    }
  }
  return (
    <div className="flex min-h-[400px] flex-1 flex-col gap-3">
      <div
        className="flex min-h-[160px] flex-1 items-center justify-center"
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
        {visible?.url ? (
          <img
            src={visible.url}
            alt={r.year + ' ' + labels[card]}
            className="aspect-[3/4] max-h-full max-w-full rounded-lg object-contain shadow-md"
            style={{ WebkitTouchCallout: 'default' }}
          />
        ) : visible?.error ? (
          <button className={quiet} onClick={() => again((x) => x + 1)}>
            图片生成失败，点此重试
          </button>
        ) : (
          <Loader2 aria-label="正在绘制" className="animate-spin" />
        )}
      </div>
      {options.multiple && (
        <div className="flex items-center justify-center gap-4">
          <button
            disabled={!index || busy}
            aria-label="上一张"
            className="p-1 disabled:opacity-20"
            onClick={() => move(-1)}
          >
            <ChevronLeft size={20} />
          </button>
          <span aria-live="polite" className="min-w-32 text-center text-sm">
            {labels[card]}　{index + 1} / {cards.length}
          </span>
          <button
            disabled={index === cards.length - 1 || busy}
            aria-label="下一张"
            className="p-1 disabled:opacity-20"
            onClick={() => move(1)}
          >
            <ChevronRight size={20} />
          </button>
        </div>
      )}
      {options.multiple && (
        <div
          ref={thumbBar}
          className={'flex gap-2 ' + (multi ? 'flex-wrap justify-center' : 'overflow-x-auto pb-1')}
        >
          {cards.map((c, i) => (
            <button
              key={c}
              disabled={busy}
              aria-pressed={multi ? chosen.includes(c) : c === card}
              onClick={() => {
                setIndex(i)
                if (multi) toggle(c)
              }}
              className={
                'flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-2 text-xs ' +
                ((multi ? chosen.includes(c) : c === card)
                  ? 'border-[#2a4b3c] bg-[#e8ede7]'
                  : 'border-stone-200')
              }
            >
              {multi && chosen.includes(c) && <Check size={13} />}
              {labels[c]}
            </button>
          ))}
        </div>
      )}
      {message && (
        <p role="status" className="text-center text-xs text-stone-600">
          {message}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {options.multiple && (
          <button
            disabled={busy}
            className={quiet}
            onClick={() => {
              setMulti(!multi)
              say('')
            }}
          >
            {multi ? '返回浏览' : '多选'}
          </button>
        )}
        {multi ? (
          <button disabled={busy || !chosen.length} onClick={() => save(selected)} className={primary}>
            保存选中（{chosen.length}）
          </button>
        ) : (
          <>
            <button disabled={busy || !visible?.url} className={primary} onClick={() => save([card])}>
              <Download size={15} />
              保存本张
            </button>
            {options.nine && (
              <button disabled={busy} className={quiet} onClick={() => save(recommended(cards))}>
                推荐九张
              </button>
            )}
            {options.multiple && (
              <button disabled={busy} className={quiet} onClick={() => save(cards)}>
                保存全部
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
