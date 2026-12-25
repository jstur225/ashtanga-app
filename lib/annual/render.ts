import { type Card, type Report, dateText, daysInMonth, duration, pad, weekday, weekNames } from './report'
import { MOON_DAYS_2026 } from '@/lib/moon-phase-data'

const ink = '#2a4b3c',
  soft = '#526854',
  rust = '#984627',
  blank = '#c1ccbc'
const song = '"Ashtanga Serif","Songti SC",SimSun,serif',
  gar = 'Garamond,"Times New Roman",serif'
const pen = 'KaiTi,"Kaiti SC",STKaiti,' + song
const monthOf = (d: string) => +d.slice(5, 7) - 1
const sum = (xs: number[]) => xs.reduce((s, n) => s + n, 0)
const monthNames = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二']
const lunar = new Map(MOON_DAYS_2026.map((m) => [m.date, m.type]))
const dayKey = (y: number, m: number, d: number) => y + '-' + pad(m) + '-' + pad(d)

async function image(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}

// Plates contain only the shared artwork and signature. All practice data stays on this canvas.
export async function renderCard(report: Report, card: Card, signal?: AbortSignal): Promise<Blob> {
  const plate = card === 'twice' ? 'jan' : card
  const [background, moons] = await Promise.all([
    image('/annual/' + plate + '.webp'),
    card === 'annual' && report.year === 2026
      ? Promise.all(['new', 'full'].map((k) => image('/moon-phase/' + k + '-moon.png')))
      : null,
    document.fonts.load('36px "Ashtanga Serif"', '我的练习日历').catch(() => null),
  ])
  if (signal?.aborted) throw new Error('年度回顾已关闭')
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1440
  const c = canvas.getContext('2d')!
  c.drawImage(background, 0, 0, 1080, 1440)
  const r = report,
    { year, dates, count, first, months } = r
  const total = dates.length
  function text(
    value: number | string,
    x: number,
    y: number,
    size: number,
    width: number,
    align: CanvasTextAlign = 'left',
    color = ink,
    font = song,
  ) {
    const s = String(value)
    c.font = size + 'px ' + font
    const m = c.measureText(s)
    if (m.width > width) c.font = (size * width) / m.width + 'px ' + font
    const box = c.measureText(s)
    c.textAlign = align
    c.textBaseline = 'alphabetic'
    c.fillStyle = color
    c.fillText(s, x, y + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2, width)
  }
  function num(n: string | number, x: number, y: number, size: number, width: number, color = ink) {
    text(n, x, y, size, width, 'center', color, gar)
  }
  function line(x: number, y: number, x2: number, y2: number, color = '#a08a5c85', width = 1.5) {
    c.strokeStyle = color
    c.lineWidth = width
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x2, y2)
    c.stroke()
  }
  function dot(x: number, y: number, radius: number, color: string | CanvasGradient = blank) {
    c.beginPath()
    c.arc(x, y, radius, 0, 2 * Math.PI)
    c.fillStyle = color
    c.fill()
  }
  function pearl(x: number, y: number, radius: number, warm = false, level = 3) {
    const colors = warm
      ? ['#963e21', '#c56e40']
      : [
          ['#a8baa4', '#c4ccbe'],
          ['#668e60', '#8da688'],
          ['#255624', '#53814a'],
          ['#183c1d', '#2f5c2e'],
        ][level - 1]
    const g = c.createLinearGradient(x - radius, y - radius, x + radius, y + radius)
    g.addColorStop(0, colors[0])
    g.addColorStop(1, colors[1])
    c.save()
    c.shadowColor = '#233c2f40'
    c.shadowBlur = radius * 0.8
    c.shadowOffsetY = radius * 0.29
    dot(x, y, radius, g)
    c.restore()
    c.strokeStyle = '#ffffff70'
    c.lineWidth = 1
    c.stroke()
  }
  const title = (s: string, width = 905) => text(s, 82, 251, 78, width)
  function note(...lines: string[]) {
    lines.forEach((s, i) =>
      text(s, 90, lines.length === 1 ? 1173 : 1145 + 61 * i, 43, 895, 'left', '#714b32', pen),
    )
  }
  function big(n: number, unit: string, width = 440) {
    const w = Math.min(width - 100, String(n).length * 84)
    num(n, 88 + w / 2, 451, 160, w)
    text(unit, 102 + w, 475, 45, width - w - 14)
  }
  function dateBox(date: string) {
    const m = monthOf(date)
    text(monthNames[m] + '月', 138, 472, 37, 150)
    text(
      [
        'January',
        'February',
        'March',
        'April',
        'May',
        'June',
        'July',
        'August',
        'September',
        'October',
        'November',
        'December',
      ][m],
      455,
      472,
      40,
      185,
      'right',
      ink,
      gar,
    )
    line(135, 522, 459, 522)
    num(+date.slice(8), 296, 670, 270, 340)
    text('星期' + weekNames[weekday(date)], 296, 831, 38, 320, 'center')
  }
  function monthStrip(values: number[], y: number, height: number) {
    const active = values.map((n, i) => ({ n, i })).filter((v) => v.n)
    const step = Math.min(280, 852 / active.length)
    active.forEach(({ n, i }, j) => {
      const x = 540 + (j - (active.length - 1) / 2) * step
      text(i + 1 + ' 月', x, y + height * 0.28, 32, step - 6, 'center', soft)
      if (active.length <= 5 && n <= 6) {
        for (let k = 0; k < n; k++)
          pearl(x + (k - (n - 1) / 2) * Math.min(33, step / 7), y + height * 0.67, 11, true)
      } else num(n, x, y + height * 0.66, 50, step - 8)
    })
  }
  const hour = (h: number) =>
    h === 0
      ? '零点'
      : h < 6
        ? '凌晨' + h + '点'
        : h < 12
          ? '早上' + h + '点'
          : h === 12
            ? '中午12点'
            : h < 18
              ? '下午' + (h - 12) + '点'
              : '晚上' + (h - 12) + '点'
  text(year + '年', 998, 105, 39, 150, 'right', ink, gar + ',' + song)
  switch (card) {
    case 'jan':
    case 'twice': {
      const d = card === 'twice' ? r.twice! : first
      const several = r.dayCounts[d] > 1
      title(card === 'twice' ? '一天，练了好几回' : monthOf(d) === 0 ? '新年第一锅汤' : '今年的第一锅汤', 700)
      dateBox(d)
      const info = several
        ? '这一天，记了 ' + r.dayCounts[d] + ' 次练习'
        : [r.firstCourse, r.firstEntry && duration(r.firstEntry.seconds)].filter(Boolean).join('  ·  ')
      text(info || '今年的第一条记录', 90, 1004, 51, 520)
      note(
        card === 'twice'
          ? '日历上是一个点，点开有好几回。'
          : +d.slice(8) <= 7
            ? '翻了翻日历，刚好是' + monthNames[monthOf(d)] + '月的第一个星期' + weekNames[weekday(d)] + '。'
            : '翻到这一页，今年的练习就从这里开始。',
      )
      break
    }
    case 'time': {
      title('把垫子上的时间加起来')
      big(r.timed.length, '次练习', 430)
      text(
        r.timed.length === count ? '一共练了' : '共 ' + count + ' 次，以上是有时长的记录',
        90,
        647,
        42,
        442,
      )
      const units = duration(r.seconds).split(/ (?=\d)/)
      const step = 844 / units.length
      units.forEach((part, i) => {
        const [n, u] = part.split(' '),
          x = 540 + step * (i - (units.length - 1) / 2)
        const w = Math.min(step - 98, n.length * 75)
        num(n, x - 44, 929, 149, w)
        text(u, x + w / 2 - 31, 953, 38, 85)
      })
      const ref = r.firstEntry?.seconds
      if (ref && ref % 60 === 0 && r.seconds >= ref * 2) {
        const remainder = r.seconds % ref
        note(
          (monthOf(first) === 0 ? '按开年那次 ' : '按今年第一练的 ') + ref / 60 + ' 分钟算，',
          '够练 ' +
            Math.floor(r.seconds / ref) +
            ' 回' +
            (remainder ? '，还多 ' + (remainder < 120 ? remainder + ' 秒' : duration(remainder)) : '') +
            '。',
        )
      } else if (r.timed.length < count) note('把记下来的时间，一次次加在一起。')
      else note('每次铺开垫子的时间，都加在了这里。')
      break
    }
    case 'course': {
      const course = r.course!
      if (course.total < count) {
        title(course.label ? '又见「' + course.label + '」' : '又见同一门课', 610)
        text(count + ' 次练习里，' + course.total + ' 次记了课名。', 88, 391, 41, 565)
        text('其中，这门课出现了', 88, 505, 37, 540)
      } else {
        title('今天练什么？', 580)
        text(course.label ? '又是「' + course.label + '」。' : '又是熟悉的那门课。', 88, 391, 55, 588)
        text(count + ' 次练习里，选了', 88, 505, 37, 540)
      }
      num(course.dates.length, 170, 606, 119, 165)
      text('次', 270, 617, 42, 88)
      pearl(124, 750, 11)
      text(course.label || '这门课', 154, 750, 30, 180)
      if (course.total > course.dates.length) {
        dot(383, 750, 8)
        text('其他课程', 409, 750, 30, 240)
      }
      const max = Math.max(...course.namedMonths)
      course.namedMonths.forEach((v, i) => {
        const x = 135 + i * 73.5
        if (max <= 15) {
          const step = Math.min(22, 175 / max)
          for (let j = 0; j < v; j++)
            j < course.months[i] ? pearl(x, 970 - j * step, step * 0.45) : dot(x, 970 - j * step, step * 0.34)
        } else {
          line(x, 970, x, 970 - (155 * v) / max, blank, 22)
          if (course.months[i]) line(x, 970, x, 970 - (155 * course.months[i]) / max, ink, 22)
        }
        num(pad(i + 1), x, 1017, 31, 60)
      })
      const covered = course.months.filter(Boolean).length
      if (course.total < count) {
        note(
          '翻到 ' + dateText(course.dates[0]) + '，再翻到 ' + dateText(course.dates.at(-1)!) + '，',
          '两页上，写着同一个课名。',
        )
      } else if (covered > 1 && covered === months.filter(Boolean).length) {
        note('有练习记录的 ' + covered + ' 个月，月月都能翻到它。')
      } else note('日历上，有 ' + new Set(course.dates).size + ' 天记着这门课。')
      break
    }
    case 'weekday': {
      const best = r.topDay
      title('星期' + weekNames[best] + '，宜熬汤', 686)
      big(r.weekdays[best], '个星期' + weekNames[best], 520)
      text(total + ' 个练习日里，数周' + weekNames[best] + '最多。', 88, 569, 37, 507)
      r.weekdays.forEach((n, i) => {
        const x = 166 + i * 125,
          step = Math.min(20, 218 / r.weekdays[best])
        if (step >= 8) for (let j = 0; j < n; j++) pearl(x, 956 - j * step, step * 0.45, i === best)
        else if (n) line(x, 960, x, 960 - n * step, i === best ? rust : ink, 22)
        num(n, x, 922 - Math.max(n - 1, 0) * step, 38, 80, i === best ? rust : ink)
        text(weekNames[i], x, 1021, 30, 65, 'center', i === best ? rust : ink)
      })
      line(107, 983, 969, 983)
      const last = dates.filter((d) => weekday(d) === best).at(-1)!
      note(
        (last === r.last ? '再看最近那次练习，' : '翻到 ') + dateText(last) + '。',
        '嘿，又是星期' + weekNames[best] + '。',
      )
      break
    }
    case 'annual': {
      text('这一年，我练了', 84, 212, 59, 474)
      num(
        total,
        86 + Math.min(120, 42 * String(total).length),
        317,
        154,
        Math.min(240, 84 * String(total).length),
      )
      text('天', 98 + Math.min(240, 84 * String(total).length), 344, 53, 72)
      if (count > total) text('共 ' + count + ' 次', 423, 346, 31, 159, 'center', soft)
      for (let m = 1; m <= 12; m++) {
        const y = 827 + (m - 6.5) * 64.8
        text(m + ' 月', 191, y, 27, 84, 'right')
        for (let d = 1; d <= daysInMonth(year, m); d++) {
          const key = dayKey(year, m, d),
            x = 264 + ((d - 1) % 16) * 41.175,
            Y = y + (d <= 16 ? -14.4 : 14.4)
          const phase = lunar.get(key)
          if (r.colors[key]) {
            pearl(x, Y, 10.8, false, r.colors[key])
            if (phase) dot(x, Y, 3.3, '#ffdf73')
          } else if (phase && moons) c.drawImage(moons[phase === 'new' ? 0 : 1], x - 11, Y - 11, 22, 22)
          else dot(x, Y, 10.8, key > r.cutoff ? '#e5e5da' : '#dcded3')
        }
      }
      break
    }
    case 'year': {
      title(total === 1 ? '我记下的这一天' : '每月练了几天？', 640)
      if (total === 1) {
        text(dateText(first) + '，星期' + weekNames[weekday(first)], 88, 385, 56, 578)
        text(
          count + ' 次练习' + (r.firstEntry ? ' · ' + duration(r.firstEntry.seconds) : ''),
          88,
          456,
          37,
          590,
        )
      } else {
        // The calendar panel starts at y=502, higher than on the other cards.
        const activeMonths = months.filter(Boolean).length
        const width = activeMonths < 10 ? 74 : 148
        num(activeMonths, 84 + width / 2, 414, 148, width)
        text('个月有练习记录。', 94 + width, 439, 42, 390)
      }
      const single = months
        .map((n, i) => (dayKey(year, i + 1, daysInMonth(year, i + 1)) <= r.cutoff ? n : 0))
        .lastIndexOf(1)
      months.forEach((n, i) => {
        const X = 107 + (i % 4) * 231,
          Y = 551 + Math.floor(i / 4) * 183
        text(i + 1 + ' 月', X, Y, 27, 80)
        text(n + ' 天', X + 176, Y, 29, 92, 'right')
        const shift = weekday(dayKey(year, i + 1, 1))
        for (let j = 0; j < daysInMonth(year, i + 1); j++) {
          const date = dayKey(year, i + 1, j + 1),
            x = X + 9 + ((shift + j) % 7) * 26.1,
            y = Y + 39 + Math.floor((shift + j) / 7) * 21
          if (r.colors[date]) pearl(x, y, 8.65, single === i)
          else dot(x, y, 4.55, date <= r.cutoff ? blank : '#e1e3d9')
        }
      })
      const unique = dates.find((d) => monthOf(d) === single)
      const practice = r.timed.find((t) => t.date === unique)
      if (unique && total > 1 && practice && r.dayCounts[unique] === 1)
        note(
          monthNames[single] + '月就那么一个点。',
          dateText(unique) + '，练了 ' + duration(practice.seconds) + '。',
        )
      else note(total === 1 ? '这一点，留给 ' + dateText(first) + '。' : '一个点，就是一个练习日。')
      break
    }
    case 'dawn': {
      const h = r.topHour
      title(hour(h) + '多，练什么？')
      text(count + ' 次练习里，有 ' + r.starts + ' 次记下了开始时间。', 88, 391, 39, 899)
      num(r.period.length, 209, 599, 168, 234)
      text('次', 344, 623, 48, 70)
      text(hour(h) + '多就开练了。', 89, 748, 41, 432)
      monthStrip(r.periodMonths, 837, 222)
      const name = r.period[0].course
      const list = r.periodMonths.map((v, i) => (v ? monthNames[i] + '月 ' + v + ' 次' : '')).filter(Boolean)
      note(
        list.length <= 4 ? list.join('，') + '。' : '这样的练习，散在 ' + list.length + ' 个月里。',
        name && r.period.every((s) => s.course === name)
          ? '清一色的「' + name + '」。'
          : '翻到这几页，都是熟悉的时刻。',
      )
      break
    }
    case 'aug': {
      const m = r.topMonth + 1,
        w = r.busiest
      const datesInPeriod = m ? dates.filter((d) => monthOf(d) === m - 1) : w!.days
      const days = m ? daysInMonth(year, m) : 7,
        offset = m ? weekday(dayKey(year, m, 1)) : 0
      const keys = Array.from({ length: days }, (_, i) =>
        m ? dayKey(year, m, i + 1) : new Date(Date.parse(w!.from) + i * 86400000).toISOString().slice(0, 10),
      )
      const allSeven = weekNames.split('').map((_, i) => keys.filter((k) => weekday(k) === i))
      const match = m
        ? allSeven.findIndex((a) =>
            a.every((k) => r.colors[k] && r.dayCounts[k] === 1 && r.timed.some((t) => t.date === k)),
          )
        : -1
      const header =
        match >= 0
          ? monthNames[m - 1] +
            '月的' +
            (allSeven[match].length === 4 ? '四' : '五') +
            '个星期' +
            weekNames[match]
          : m
            ? '练得最勤的月份'
            : '练得最勤的一周'
      title(header, 875)
      big(datesInPeriod.length, '天')
      text(
        m ? '完整月份里，数' + monthNames[m - 1] + '月最多。' : '完整周里，这周练得最多。',
        88,
        558,
        35,
        451,
      )
      if (!m) text(dateText(w!.from) + '  至  ' + dateText(w!.to), 540, 743, 42, 856, 'center')
      const X = (i: number) => (match >= 0 ? 146 + i * 85.5 : 155 + i * 128)
      for (let i = 0; i < 7; i++)
        text(weekNames[i], X(i), m ? 707 : 865, 29, 65, 'center', match === i ? rust : ink)
      line(106, m ? 736 : 906, 972, m ? 736 : 906)
      if (match >= 0) text('练习时长', 959, 707, 28, 188, 'right', rust)
      keys.forEach((k, j) => {
        const col = (offset + j) % 7,
          x = X(col),
          y = m ? 766 + Math.floor((offset + j) / 7) * 53 : 978
        if (r.colors[k]) pearl(x, y, 22.8, col === match)
        num(+k.slice(-2), x, y, 31, 44, r.colors[k] ? '#fffef3' : soft)
        if (col === match) {
          const d = r.timed.find((t) => t.date === k)!
          text(+k.slice(-2) + ' 日', 801, y, 25, 88, 'right', rust)
          text(duration(d.seconds), 962, y, 29, 147, 'right', rust)
        }
      })
      if (match >= 0) {
        const samples = allSeven[match].map((k) => r.timed.find((t) => t.date === k)!.seconds)
        const a = Math.min(...samples),
          b = Math.max(...samples)
        note(
          a === b
            ? '这几回，都练了 ' + duration(a) + '。'
            : duration(a) + ' 也好，' + duration(b) + ' 也好，',
          '日历上都是一个点。',
        )
      } else
        note(
          '从 ' +
            dateText(datesInPeriod[0]) +
            ' 到 ' +
            dateText(datesInPeriod.at(-1)!) +
            '，记下了 ' +
            datesInPeriod.length +
            ' 天。',
        )
      break
    }
    case 'long': {
      const t = r.longest!,
        m = monthOf(t.date)
      const morning = t.hour !== null && t.hour >= 5 && t.hour < 9 && t.seconds >= 7200
      title(morning ? monthNames[m] + '月，一个长长的早晨' : '练得最久的那一天')
      text(dateText(t.date), 126, 509, 40, 212)
      line(348, 474, 348, 540)
      text('星期' + weekNames[weekday(t.date)], 423, 509, 34, 124, 'center')
      text(t.course ? '这次「' + t.course + '」练了' : '这次练了', 85, 722, 41, 450)
      text(duration(t.seconds), 82, 877, 82, 474)
      text(r.timed.length + ' 次有时长的练习里，最长的一次。', 88, 1035, 37, 500)
      note(morning ? '那天的练习，从' + hour(t.hour!) + '多开始。' : '那天，垫子铺开了好久。')
      break
    }
    case 'win': {
      const n = sum(r.breakthroughs)
      title('这一天，我想记个「突破」')
      big(n, '次练习', 511)
      text('我标了「突破」。', 87, 616, 44, 465)
      if (n > 30) {
        r.breakthroughs.forEach((count, i) => {
          const x = 340 + ((i % 4) - 1.5) * 106
          const y = 765 + Math.floor(i / 4) * 86
          text(i + 1 + '月', x, y - 21, 24, 88, 'center', soft)
          num(count, x, y + 14, 37, 90, count ? rust : '#999e91')
        })
      } else {
        const cols = Math.min(n, Math.ceil(Math.sqrt(n * 1.5)))
        const rows = Math.ceil(n / cols)
        const s = Math.min(79, 431 / cols, 206 / rows)
        for (let i = 0; i < n; i++) {
          const x = 340 + ((i % cols) - (cols - 1) / 2) * s,
            y = 849 + (Math.floor(i / cols) - (rows - 1) / 2) * s
          c.save()
          c.translate(x, y)
          c.rotate(i * 0.43)
          for (let k = 0; k < 6; k++) {
            c.rotate(Math.PI / 3)
            c.beginPath()
            c.ellipse(0, -s * 0.18, s * 0.104, s * 0.18, 0, 0, 2 * Math.PI)
            c.fillStyle = '#b7613bd0'
            c.fill()
          }
          dot(0, 0, s * 0.077, '#fce9c2')
          c.restore()
        }
      }
      text(
        n > 30
          ? '每月标记次数'
          : '散落在 ' + r.breakthroughs.filter(Boolean).length + ' 个月里。',
        340,
        1014,
        35,
        430,
        'center',
      )
      note('那一步有多大，只有我和垫子知道。')
      break
    }
    case 'week': {
      const s = r.streak!
      title('最长连续练了几周？')
      big(s.length, '周')
      text('每周至少练了一天。', 87, 578, 41, 490)
      text(dateText(s.from), 136, 766, 43, 250)
      text(dateText(s.to), 944, 766, 43, 250, 'right')
      line(404, 766, 676, 766)
      const rows = Math.ceil(s.length / 15),
        cols = Math.ceil(s.length / rows)
      const beads = Array.from({ length: s.length }, (_, i) => {
        const col = i % cols,
          row = Math.floor(i / cols),
          last = Math.min(cols, s.length - row * cols)
        const t = col / (Math.max(2, last) - 1),
          x = last === 1 ? 540 : 144 + t * 792
        const y = rows === 1 ? 881 + 88 * 4 * t * (1 - t) : 842 + row * 58
        if (col > 0) {
          const prev = (col - 1) / (last - 1)
          line(144 + prev * 792, rows === 1 ? 881 + 88 * 4 * prev * (1 - prev) : y, x, y, '#ae874b', 2)
        }
        return { x, y }
      })
      beads.forEach(({ x, y }, i) => {
        pearl(x, y, rows === 1 ? Math.min(29, 368 / cols) : 23)
        num(i + 1, x, y + 1, rows === 1 ? 31 : 25, 39, '#fffbee')
      })
      note(s.ties > 1 ? '这样的连续练习，今年有 ' + s.ties + ' 段。' : '铺开，卷起。下个星期，又铺开。')
      break
    }
    case 'photo': {
      title('日记里，夹着照片', 683)
      big(sum(r.photos), '个练习日', 397)
      text('我给记录附了照片。', 86, 606, 39, 398)
      monthStrip(r.photos, 826, 238)
      const active = r.photos.map((n, i) => (n ? monthNames[i] + '月' : '')).filter(Boolean)
      note('这些照片，夹在 ' + active.length + ' 个月的记录里。', '拍了什么，就留在我的日记里。')
      break
    }
  }
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => {
      canvas.width = canvas.height = 0
      if (blob) resolve(blob)
      else reject(new Error('无法生成图片'))
    }, 'image/png'),
  )
}
