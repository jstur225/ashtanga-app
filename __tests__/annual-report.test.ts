import { describe, expect, it, vi } from 'vitest'
import { buildReport, cardLabel, daysInMonth, duration, type Entry } from '@/lib/annual/report'
import { collectYear } from '@/lib/annual/source'

function row(date: string, fields: Partial<Entry> = {}): Entry {
  return { id: date, date, updated_at: '2026-01-01T00:00:00Z', type: '一序列', duration: 0, ...fields }
}
const year = (entries: Entry[], owner?: string) => buildReport(entries, 2026, '2026-12-24', owner)
const localTime = (date: string) => new Date(date + 'T06:30:00').toISOString()

describe('年度手账', () => {
  it('色阶优先用记录自身，其次用热力图同一套课名颜色', () => {
    const colors = new Map([['一序列', 2]])
    expect(
      buildReport(
        [row('2026-01-01'), row('2026-01-02', { color_level: 1 })],
        2026,
        '2026-01-02',
        undefined,
        colors,
      )?.colors,
    ).toEqual({ '2026-01-01': 2, '2026-01-02': 1 })
  })
  it('按账号隔离，按最新状态排除删除、改期、教程、草稿、未来和非法日期', () => {
    const updated_at = '2026-10-22T01:00:00Z'
    const entries = [
      row('2026-01-01'),
      row('2026-01-01', { updated_at, deleted_at: updated_at }),
      row('2026-01-02'),
      row('2025-12-31', { id: '2026-01-02', updated_at }),
      row('2026-02-29'),
      row('2026-12-25'),
      row('2026-01-03', { type: '草稿' }),
      row('2026-01-04', { is_tutorial: true }),
      row('2026-01-05', { id: 'tutorial-1' }),
      row('2026-01-06', { user_id: 'A' }),
      row('2026-01-07', { user_id: 'B' }),
    ]
    expect(year(entries)).toBeNull()
    expect(year(entries, 'A')?.dates).toEqual(['2026-01-06'])
    expect(year(entries, 'B')?.dates).toEqual(['2026-01-07'])
  })
  it('仅一天保留纪念图，闰年二月与年底边界正确', () => {
    const r = buildReport(
      [row('2024-02-29', { photos: ['private'], breakthrough: 'private', duration: 30 })],
      2024,
      '2026-01-01',
    )!
    expect(daysInMonth(2024, 2)).toBe(29)
    expect(r.cards).toEqual(['year'])
    expect(r.cutoff).toBe('2024-12-31')
    expect(r.months[1]).toBe(1)
  })
  it('同日按一次练习日和多次课程分别计数，仅保留正秒数与可靠的本地开始时刻', () => {
    const date = '2026-03-10'
    const r = year([
      row(date, { duration: 3601, start_time: localTime(date), color_level: 4 }),
      row(date, { id: '2', duration: 120, color_level: 1, start_time: '2026-03-10T08:00:00' }),
      row('2026-03-11', { duration: -1, start_time: localTime(date) }),
    ])!
    expect([r.count, r.dates.length, r.timed.length, r.starts, r.colors[date]]).toEqual([3, 2, 2, 1, 4])
    expect(duration(r.seconds)).toBe('1 小时 2 分 1 秒')
    expect(r.course?.months[2]).toBe(3)
    expect(r.course?.namedMonths[2]).toBe(3)
    expect(cardLabel(r, 'course')).toBe('常练课程')
    expect(r.months[2]).toBe(2)
    expect(r.cards).toContain('twice')
    expect(r.cards).not.toContain('dawn')
  })
  it('只有少量课名时保留跨日重复的事实，月图只统计有课名的次数', () => {
    const entries = Array.from({ length: 31 }, (_, i) =>
      row('2026-01-' + String(i + 1).padStart(2, '0'), { type: '  ' }),
    )
    const r = year([
      ...entries,
      row('2026-02-01', { type: 'PRIVATE' }),
      row('2026-02-01', { id: 'second', type: 'PRIVATE' }),
      row('2026-02-02', { type: '' }),
      row('2026-02-03'),
      row('2026-03-01', { type: ' PRIVATE ' }),
    ])!
    expect(r.count).toBe(36)
    expect(r.cards).toContain('course')
    expect(cardLabel(r, 'course')).toBe('练过的课')
    expect(r.course?.label).toBe('')
    expect(r.course?.total).toBe(4)
    expect(r.course?.namedMonths.slice(0, 3)).toEqual([0, 3, 1])
    expect(r.course?.months.slice(0, 3)).toEqual([0, 2, 1])
    expect(r.months.slice(0, 3)).toEqual([31, 3, 1])
    expect(JSON.stringify(r)).not.toContain('PRIVATE')
  })
  it('没填课名、只填过一次或只在同一天重复时跳过课程页', () => {
    const entries = [row('2026-01-01', { type: '' }), row('2026-01-02', { type: '  ' })]
    expect(year(entries)?.cards).not.toContain('course')
    entries.push(row('2026-01-03'))
    expect(year(entries)?.cards).not.toContain('course')
    entries.push(row('2026-01-03', { id: 'again' }))
    expect(year(entries)?.cards).not.toContain('course')
  })
  it('按周一至周日跨月去重，遇空周中断，并列保留最早一段', () => {
    const r = year(['01-26', '02-01', '02-02', '02-03', '02-16', '02-28'].map((d) => row('2026-' + d)))!
    expect(r.active).toBe(4)
    expect(r.streak).toEqual({ from: '2026-01-26', to: '2026-02-08', length: 2, ties: 2 })
    expect(r.busiest).toBeNull()
    expect(r.cards).toContain('week')
  })
  it('每周一天也能连续十二周，年初和当周的区间裁至报告范围', () => {
    const dates = Array.from({ length: 12 }, (_, i) =>
      new Date(Date.UTC(2026, 0, 5 + i * 7)).toISOString().slice(0, 10),
    )
    expect(year(dates.map((d) => row(d)))?.streak).toEqual({
      from: '2026-01-05',
      to: '2026-03-29',
      length: 12,
      ties: 1,
    })
    const r = buildReport([row('2026-01-01'), row('2026-01-06')], 2026, '2026-01-06')!
    expect(r.streak).toMatchObject({ from: '2026-01-01', to: '2026-01-06', length: 2 })
    expect(r.busiest).toBeNull()
  })
  it('并列不指定唯一最高项，不输出自定义课名、私人突破文字或照片地址', () => {
    const entries = ['01-01', '02-03', '04-05', '05-06'].map((d, i) =>
      row('2026-' + d, {
        type: 'PRIVATE' + (i % 2),
        duration: 60,
        breakthrough: 'PRIVATE',
        photos: '["PRIVATE"]',
      }),
    )
    const r = year(entries)!
    expect([r.course, r.longest, r.topMonth, r.topDay]).toEqual([null, null, -1, -1])
    entries[0].type = 'PRIVATE1'
    expect(year(entries)?.course?.label).toBe('')
    expect(JSON.stringify(year(entries))).not.toContain('PRIVATE')
  })
  it('全部有内容时保留十二张，全年总览和月历分别出图', () => {
    const entries = ['01-05', '01-12', '01-13', '02-02'].map((d, i) => {
      const date = '2026-' + d
      return row(date, { duration: 60 + i, start_time: localTime(date), breakthrough: '标记' })
    })
    expect(year(entries)?.cards).toHaveLength(11)
    entries[0].photos = ['private']
    const cards = year(entries)!.cards
    expect(cards).toHaveLength(12)
    expect(cards).toContain('year')
    expect(cards).toContain('annual')
    expect(new Set(cards).size).toBe(12)
    expect(year([...entries, { ...entries[0], id: 'extra' }])?.cards).toHaveLength(12)
  })
})

describe('已登录账号的年度读取', () => {
  const signal = new AbortController().signal
  const entry = row('2026-01-01', { user_id: 'a' })
  it('按实际返回量翻页，读取超过默认上限的全部记录', async () => {
    const all = Array.from({ length: 1001 }, (_, i) => ({ ...entry, id: String(i) }))
    const read = vi.fn(async (start: number, end: number) => ({
      data: all.slice(start, end + 1),
      count: all.length,
      error: null,
    }))
    expect(await collectYear('a', read, signal)).toEqual(all)
    expect(read).toHaveBeenCalledTimes(6)
  })
  it('拒绝缺页、重复、错账号、数量变动、查询失败和已取消请求', async () => {
    for (const data of [[], [entry], [{ ...entry, id: '2', user_id: 'b' }]]) {
      const read = vi
        .fn()
        .mockResolvedValueOnce({ data: [entry], count: 2 })
        .mockResolvedValueOnce({ data, count: 2 })
      await expect(collectYear('a', read, signal)).rejects.toThrow()
    }
    const changed = vi
      .fn()
      .mockResolvedValueOnce({ data: [entry], count: 2 })
      .mockResolvedValueOnce({ data: [], count: 1 })
    await expect(collectYear('a', changed, signal)).rejects.toThrow()
    await expect(
      collectYear('a', async () => ({ data: null, count: null, error: 'failed' }), signal),
    ).rejects.toThrow()
    const ac = new AbortController()
    ac.abort()
    const read = vi.fn()
    await expect(collectYear('a', read, ac.signal)).rejects.toThrow()
    expect(read).not.toHaveBeenCalled()
  })
})
