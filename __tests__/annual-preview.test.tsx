import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import AnnualReport from '@/components/annual/AnnualReport'
import { renderCard } from '@/lib/annual/render'
import { readYear } from '@/lib/annual/source'

vi.mock('@/lib/annual/render', () => ({ renderCard: vi.fn() }))
vi.mock('@/lib/annual/source', () => ({ readYear: vi.fn() }))

const records = ['2026-01-01', '2026-01-02', '2025-12-31', '2027-01-01'].map((date) => ({
  id: date,
  date,
  type: '',
  duration: 0,
  updated_at: date,
}))
const props = { records, options: [], isPro: false, onClose: vi.fn() }
const revoke = vi.fn()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2027, 0, 15))
  let id = 0
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:preview-' + ++id
      static revokeObjectURL = revoke
    },
  )
  vi.mocked(renderCard).mockResolvedValue(new Blob(['png']))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

async function loadImage(img: HTMLImageElement) {
  img.decode = vi.fn().mockResolvedValue(undefined)
  fireEvent.load(img)
}

async function openBook() {
  render(<AnnualReport {...props} />)
  await waitFor(() => expect(document.querySelectorAll('img')).toHaveLength(3))
  for (const img of document.querySelectorAll('img')) await loadImage(img)
  await screen.findByText('保存全部')
  return screen.getByRole('img')
}

describe('年度回顾预览', () => {
  it('登录后只使用该账号的年度查询结果，课名不全时翻页和保存使用中性名称', async () => {
    vi.mocked(readYear).mockResolvedValueOnce(
      ['03-01', '03-02', '03-03'].map((d, i) => ({
        ...records[0],
        user_id: 'account',
        date: '2026-' + d,
        id: d,
        type: i === 1 ? '' : '一序列',
      })),
    )
    render(<AnnualReport {...props} owner="account" />)
    expect(await screen.findByAltText('2026 练过的课')).toBeTruthy()
    expect(readYear).toHaveBeenCalledWith('account', 2026, expect.any(AbortSignal))
    const report = vi.mocked(renderCard).mock.calls[0][0]
    expect(report.dates).toEqual(['2026-03-01', '2026-03-02', '2026-03-03'])
    await waitFor(() => expect(document.querySelectorAll('img')).toHaveLength(report.cards.length))
    for (const img of document.querySelectorAll('img')) await loadImage(img)
    fireEvent.click(await screen.findByLabelText('下一张'))
    expect(screen.getByText(/练过的课\s+2 \//)).toBeTruthy()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      fireEvent.click(screen.getByText('保存本张'))
      expect(click).toHaveBeenCalledTimes(1)
      expect(click.mock.contexts[0]).toMatchObject({ download: '熬汤日记-2026-02-练过的课.png' })
      expect(await screen.findByText(/已请求下载/)).toBeTruthy()
    } finally {
      click.mockRestore()
    }
  })
  it('纵向滑动、多指和已取消的触摸不翻页，单指横滑一次翻一张', async () => {
    const img = await openBook()
    const start = { clientX: 220, clientY: 100 }
    const end = { clientX: 100, clientY: 110 }
    const begin = { touches: [start], changedTouches: [start] }
    fireEvent.touchStart(img, begin)
    fireEvent.touchEnd(img, { changedTouches: [{ ...end, clientY: 300 }] })
    fireEvent.touchStart(img, { touches: [start, end], changedTouches: [end] })
    fireEvent.touchEnd(img, { changedTouches: [end] })
    fireEvent.touchStart(img, begin)
    fireEvent.touchCancel(img)
    fireEvent.touchEnd(img, { changedTouches: [end] })
    expect(screen.getByRole('img')).toBe(img)
    fireEvent.touchStart(img, begin)
    fireEvent.touchEnd(img, { changedTouches: [end] })
    expect(screen.getByRole('img').getAttribute('alt')).toBe('2026 全年总览')
  })
  it('取消或拒绝目录写入时不发起批量下载，部分失败时定位第一张未保存的图', async () => {
    const getFileHandle = vi.fn(async (name: string) => {
      if (name.includes('-02-')) throw new Error('write failed')
      return { createWritable: async () => ({ write: vi.fn(), close: vi.fn() }) }
    })
    const picker = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('cancel', 'AbortError'))
      .mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'))
      .mockResolvedValueOnce({ getFileHandle })
    vi.stubGlobal('showDirectoryPicker', picker)
    const first = await openBook()
    const save = screen.getByText('保存全部') as HTMLButtonElement
    fireEvent.click(save)
    await waitFor(() => expect(save.disabled).toBe(false))
    expect(screen.getByRole('status').textContent).toBe('')
    fireEvent.click(save)
    await screen.findByText(/没有写入权限/)
    expect(screen.getByRole('img')).toBe(first)
    expect(getFileHandle).not.toHaveBeenCalled()
    fireEvent.click(save)
    await screen.findByText('第 2 张未保存，请重试')
    expect(getFileHandle).toHaveBeenCalledTimes(3)
    expect(screen.getByRole('img').getAttribute('alt')).toBe('2026 全年总览')
  })
  it('最后一张解码完成后才出现图片、翻页和两种保存操作，翻页复用成品', async () => {
    const { unmount } = render(<AnnualReport {...props} />)
    expect(screen.getByText('正在生成年度回顾…')).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
    await waitFor(() => expect(document.querySelectorAll('img')).toHaveLength(3))
    const images = Array.from(document.querySelectorAll('img'))
    await loadImage(images[0])
    await loadImage(images[1])
    await screen.findByText('2 / 3')
    let finish!: () => void
    images[2].decode = () =>
      new Promise<void>((resolve) => {
        finish = resolve
      })
    fireEvent.load(images[2])
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.queryByLabelText('下一张')).toBeNull()
    expect(screen.queryByText('保存本张')).toBeNull()
    expect(screen.queryByText('保存全部')).toBeNull()
    finish()
    await screen.findByText('保存全部')
    expect(screen.getByText('保存本张')).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(5)
    expect(screen.getByRole('img')).toBe(images[0])
    fireEvent.click(screen.getByLabelText('下一张'))
    expect(screen.getByRole('img')).toBe(images[1])
    fireEvent.click(screen.getByLabelText('上一张'))
    expect(screen.getByRole('img')).toBe(images[0])
    expect(renderCard).toHaveBeenCalledTimes(3)
    unmount()
    expect(revoke).toHaveBeenCalledTimes(3)
  })
  it('图片出错后不展示半套回顾，可重试，单张不重复显示保存全部', async () => {
    vi.mocked(renderCard).mockRejectedValueOnce(Error('failed'))
    render(<AnnualReport {...props} records={records.slice(0, 1)} />)
    fireEvent.click(await screen.findByText('重新生成'))
    const img = await screen.findByAltText('2026 每月天数')
    await loadImage(img as HTMLImageElement)
    await screen.findByText('保存本张')
    expect(screen.queryByText('保存全部')).toBeNull()
    expect(screen.queryByLabelText('下一张')).toBeNull()
  })
  it('跨年后仍只统计 2026 年，不显示切年，关闭时取消剩余任务', async () => {
    vi.mocked(renderCard).mockImplementation(() => new Promise(() => {}))
    const { unmount } = render(<AnnualReport {...props} />)
    expect(screen.getByText('2026年度回顾')).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
    await waitFor(() => expect(renderCard).toHaveBeenCalledTimes(2))
    const [report, , signal] = vi.mocked(renderCard).mock.calls[0]
    expect(report.dates).toEqual(['2026-01-01', '2026-01-02'])
    unmount()
    expect(signal?.aborted).toBe(true)
  })
  it('没有 2026 记录时不回退到其他年份', async () => {
    render(<AnnualReport {...props} records={records.slice(2)} />)
    expect(await screen.findByText('2026 年还没有练习记录')).toBeTruthy()
    expect(renderCard).not.toHaveBeenCalled()
  })
})
