import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import AnnualReport from '@/components/annual/AnnualReport'
import { renderCard } from '@/lib/annual/render'

vi.mock('@/lib/annual/render', () => ({ renderCard: vi.fn() }))

const records = ['2024-01-01', '2024-01-02'].map((date) => ({
  id: date,
  date,
  type: '',
  duration: 0,
  updated_at: date,
}))
const props = { records, options: [], isPro: false, onClose: vi.fn() }
const revoke = vi.fn()

beforeEach(() => {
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
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

async function loadImage(img: HTMLImageElement) {
  img.decode = vi.fn().mockResolvedValue(undefined)
  fireEvent.load(img)
}

describe('年度回顾预览', () => {
  it('最后一张解码完成后才出现图片、翻页和两种保存操作，翻页复用成品', async () => {
    const { unmount } = render(<AnnualReport {...props} initialYear={2024} />)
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
    render(<AnnualReport {...props} initialYear={2024} records={records.slice(0, 1)} />)
    fireEvent.click(await screen.findByText('重新生成'))
    const img = await screen.findByAltText('2024 每月天数')
    await loadImage(img as HTMLImageElement)
    await screen.findByText('保存本张')
    expect(screen.queryByText('保存全部')).toBeNull()
    expect(screen.queryByLabelText('下一张')).toBeNull()
  })
  it('常驻入口可换年份，进行中的生成任务随年份切换取消', async () => {
    vi.mocked(renderCard).mockImplementation(() => new Promise(() => {}))
    render(<AnnualReport {...props} />)
    await screen.findByText(/年还没有练习记录/)
    const years = screen.getByLabelText('切换年份')
    fireEvent.change(years, { target: { value: '2024' } })
    await waitFor(() => expect(renderCard).toHaveBeenCalledTimes(2))
    const signal = vi.mocked(renderCard).mock.calls[0][2]
    fireEvent.change(years, { target: { value: '2023' } })
    expect(signal?.aborted).toBe(true)
    expect(await screen.findByText('2023 年还没有练习记录')).toBeTruthy()
    expect(screen.queryByText('保存本张')).toBeNull()
  })
})
