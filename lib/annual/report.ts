import type { PracticeRecord } from '@/lib/supabase'
import { dedupeRecordsById } from '@/lib/sync-utils'
import { parseRemotePhotos } from '@/lib/sync-mappers'

export type Entry = Pick<PracticeRecord, 'id' | 'date' | 'type' | 'duration' | 'updated_at'> &
  Partial<Omit<PracticeRecord, 'photos' | 'notes'>> & { photos?: unknown }

export const cardOrder = [
  'jan',
  'time',
  'course',
  'weekday',
  'annual',
  'year',
  'dawn',
  'aug',
  'long',
  'win',
  'week',
  'photo',
  'twice',
] as const
export type Card = (typeof cardOrder)[number]
export const labels: Record<Card, string> = {
  jan: '第一练',
  time: '累计时长',
  course: '常练课程',
  weekday: '星期分布',
  annual: '全年总览',
  year: '每月天数',
  dawn: '练习时段',
  aug: '最密时段',
  long: '最长一练',
  win: '突破',
  week: '连续练习',
  photo: '照片',
  twice: '同日多练',
}
export const pad = (n: number) => String(n).padStart(2, '0')
export const dateText = (date: string) => Number(date.slice(5, 7)) + ' 月 ' + Number(date.slice(8)) + ' 日'
export const daysInMonth = (year: number, m: number) => new Date(Date.UTC(year, m, 0)).getUTCDate()
const DAY = 86400000
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
export const weekday = (date: string) => (new Date(date).getUTCDay() + 6) % 7
export const weekNames = '一二三四五六日'
export function localDate(d = new Date()) {
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
}
function validDate(d: string) {
  return /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && iso(Date.parse(d)) === d
}
export function duration(sec: number) {
  return [
    [Math.floor(sec / 3600), '小时'],
    [Math.floor(sec / 60) % 60, '分'],
    [sec % 60, '秒'],
  ]
    .filter(([v]) => v)
    .map(([v, u]) => v + ' ' + u)
    .join(' ')
    .replace(/分$/, '分钟')
}

// A time without an explicit UTC offset, or falling on a different local date,
// cannot tell us what time this practice began.
function startHour(row: Entry) {
  if (!row.start_time || !/(Z|[+-]\d\d:?\d\d)$/i.test(row.start_time)) return null
  const d = new Date(row.start_time)
  return localDate(d) === row.date ? d.getHours() : null
}
function tally(items: number[], size: number) {
  const a = Array<number>(size).fill(0)
  for (const i of items) a[i]++
  return a
}
function peak(a: number[]) {
  const n = Math.max(...a)
  return n > 0 && a.indexOf(n) === a.lastIndexOf(n) ? a.indexOf(n) : -1
}
function weekly(dates: string[], begin: string, end: string) {
  const map = new Map<number, string[]>()
  for (const d of dates) {
    const monday = Date.parse(d) - weekday(d) * DAY
    const list = map.get(monday) ?? []
    list.push(d)
    map.set(monday, list)
  }
  const weeks = Array.from(map.keys()).sort((a, b) => a - b)
  let length = 0,
    start = 0,
    best = 0,
    ties = 0
  weeks.forEach((monday, i) => {
    if (i && monday - weeks[i - 1] !== 7 * DAY) start = i
    const n = i - start + 1
    if (n > length) {
      length = n
      best = start
      ties = 1
    } else if (n === length) ties++
  })
  const streak = length
    ? {
        length,
        ties,
        from: iso(Math.max(Date.parse(begin), weeks[best])),
        to: iso(Math.min(Date.parse(end), weeks[best + length - 1] + 6 * DAY)),
      }
    : null
  const full = weeks.filter((w) => iso(w) >= begin && iso(w + 6 * DAY) <= end)
  const index = peak(full.map((w) => map.get(w)!.length))
  const w = full[index]
  const busiest =
    full.length >= 2 && index >= 0 && map.get(w)!.length > 1
      ? { from: iso(w), to: iso(w + 6 * DAY), days: map.get(w)! }
      : null
  return { streak, busiest, active: weeks.length }
}

const preset = new Set(['一序列', '半序列', '二序列', '三序列', '拜日式'])
const safeCourse = (name: string) => (preset.has(name) ? name : '')
export function buildReport(
  source: Entry[],
  year: number,
  today: string,
  owner?: string,
  typeColors?: ReadonlyMap<string, number>,
) {
  const begin = year + '-01-01',
    end = year + '-12-31'
  const cutoff = today < end ? today : end
  const rows = dedupeRecordsById(source.filter((r) => (owner ? r.user_id === owner : !r.user_id)))
    .filter(
      (r) =>
        r.id &&
        !r.deleted_at &&
        !r.is_tutorial &&
        !r.id.startsWith('tutorial-') &&
        r.type?.trim() !== '草稿' &&
        validDate(r.date) &&
        r.date >= begin &&
        r.date <= cutoff,
    )
    .sort((a, b) => a.date.localeCompare(b.date))
  if (!rows.length) return null
  const dates = [...new Set(rows.map((r) => r.date))]
  const byMonth = (d: string) => Number(d.slice(5, 7)) - 1
  const months = tally(dates.map(byMonth), 12),
    weekdays = tally(dates.map(weekday), 7)
  const count = rows.length,
    weeklyStats = weekly(dates, begin, cutoff)
  const topDay = peak(weekdays)
  const completed = months.map((n, i) =>
    year + '-' + pad(i + 1) + '-' + daysInMonth(year, i + 1) <= cutoff ? n : 0,
  )
  const topMonth = completed.filter(Boolean).length >= 2 ? peak(completed) : -1
  const dayCounts: Record<string, number> = {},
    colors: Record<string, number> = {}
  const courses = new Map<string, string[]>()
  const timed: { date: string; seconds: number; course: string; hour: number | null }[] = []
  const starts: { date: string; hour: number; course: string }[] = []
  const breakthroughs: string[] = [],
    photos = new Set<string>()
  for (const row of rows) {
    const date = row.date,
      name = row.type?.trim() || '',
      course = safeCourse(name)
    const hour = startHour(row)
    dayCounts[date] = (dayCounts[date] ?? 0) + 1
    const rawLevel = row.color_level ?? typeColors?.get(row.type) ?? 3
    const level = [1, 2, 3, 4].includes(rawLevel) ? rawLevel : 3
    colors[date] = Math.max(colors[date] || 0, level)
    if (name) {
      const group = courses.get(name) ?? []
      group.push(date)
      courses.set(name, group)
    }
    if (Number.isFinite(row.duration) && row.duration >= 1)
      timed.push({ date, seconds: Math.floor(row.duration), course, hour })
    if (hour != null) starts.push({ date, hour, course })
    if (typeof row.breakthrough === 'string' && row.breakthrough.trim()) breakthroughs.push(date)
    if (parseRemotePhotos(row.photos).some((p) => p.trim())) photos.add(date)
  }
  const byCourse = [...courses.entries()].sort((a, b) => b[1].length - a[1].length)
  const [name, occurrences] = byCourse[0] ?? ['', []]
  const course =
    new Set(occurrences).size >= 2 && occurrences.length !== byCourse[1]?.[1].length
      ? {
          label: safeCourse(name),
          dates: occurrences,
          months: tally(occurrences.map(byMonth), 12),
          allMonths: tally(
            rows.map((r) => byMonth(r.date)),
            12,
          ),
          total: byCourse.reduce((n, [, all]) => n + all.length, 0),
        }
      : null
  const topHour = peak(
    tally(
      starts.map((s) => s.hour),
      24,
    ),
  )
  const period = starts.filter((s) => s.hour === topHour)
  const seconds = timed.reduce((sum, r) => sum + r.seconds, 0)
  const longestIndex = peak(timed.map((r) => r.seconds))
  const longest = longestIndex >= 0 && timed.length > 1 ? timed[longestIndex] : null
  const twice = dates.find((date) => dayCounts[date] > 1)
  const first = dates[0],
    last = dates[dates.length - 1]
  const firstEntry = dayCounts[first] === 1 ? timed.find((t) => t.date === first) : undefined
  const cards: Card[] = []
  if (dates.length > 1) cards.push('jan')
  if (timed.length >= 2) cards.push('time')
  if (course) cards.push('course')
  if (topDay >= 0 && weekdays[topDay] > 1) cards.push('weekday')
  if (dates.length > 1) cards.push('annual')
  cards.push('year')
  if (dates.length > 1 && period.length > 1) cards.push('dawn')
  if (topMonth >= 0 || weeklyStats.busiest) cards.push('aug')
  if (dates.length > 1 && longest) cards.push('long')
  if (dates.length > 1 && breakthroughs.length) cards.push('win')
  if ((weeklyStats.streak?.length ?? 0) > 1) cards.push('week')
  if (dates.length > 1 && photos.size) cards.push('photo')
  if (twice && dates.length > 1 && cards.length < 12) cards.push('twice')
  return {
    year,
    cutoff,
    dates,
    first,
    last,
    count,
    firstEntry,
    firstCourse: dayCounts[first] === 1 ? safeCourse(rows[0].type) : '',
    months,
    weekdays,
    topDay,
    topMonth,
    dayCounts,
    colors,
    course,
    seconds,
    timed,
    longest,
    starts: starts.length,
    period,
    topHour,
    periodMonths: tally(
      period.map((v) => byMonth(v.date)),
      12,
    ),
    breakthroughs: tally(breakthroughs.map(byMonth), 12),
    photos: tally([...photos].map(byMonth), 12),
    ...weeklyStats,
    twice,
    cards,
  }
}
export type Report = NonNullable<ReturnType<typeof buildReport>>
export function saveChoices(n: number) {
  return { current: n > 0, multiple: n > 1, nine: n > 9 }
}
export function recommended(cards: Card[]) {
  if (cards.length <= 9) return cards
  const center = cards.includes('annual') ? 'annual' : 'year'
  const others: Card[] = cards.filter((c) => c !== 'annual' && c !== 'year').slice(0, 8)
  others.splice(4, 0, center)
  return others
}
