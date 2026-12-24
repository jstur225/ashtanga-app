import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import AnnualReport from '@/components/annual/AnnualReport'
import { renderCard } from '@/lib/annual/render'

vi.mock('@/lib/annual/render', () => ({ renderCard: vi.fn() }))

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

describe('年度回顾预览', () => {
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
