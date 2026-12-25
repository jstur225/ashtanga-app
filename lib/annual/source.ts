import { supabase, TABLES } from '@/lib/supabase'
import type { Entry } from './report'

type ReadPage = (
  start: number,
  end: number,
) => Promise<{ data: Entry[] | null; count: number | null; error: unknown }>
export async function collectYear(owner: string, read: ReadPage, signal: AbortSignal) {
  if (!owner) throw Error('缺少账号')
  const results: Entry[] = [],
    ids = new Set<string>()
  let expected: number | null = null
  do {
    if (signal.aborted) throw Error('读取已取消')
    const { data, count, error } = await read(results.length, results.length + 199)
    if (signal.aborted) throw Error('读取已取消')
    if (error || !data || count == null || count < 0) throw Error('未能读取完整记录')
    if (expected !== null && count !== expected) throw Error('记录已更新，请重试')
    expected = count
    if (!data.length && results.length < count) throw Error('记录未读完')
    for (const row of data) {
      if (!row.id || ids.has(row.id) || row.user_id !== owner) throw Error('记录范围变化，请重试')
      ids.add(row.id)
      results.push(row)
    }
  } while (results.length < expected)
  if (results.length !== expected) throw Error('记录数量变化，请重试')
  return results
}

export function readYear(owner: string, year: number, signal: AbortSignal) {
  // The sync cache can be truncated. Read the signed-in user's year in stable pages.
  return collectYear(
    owner,
    async (start, end) => {
      const { data, error, count } = await supabase
        .from(TABLES.PRACTICE_RECORDS)
        .select(
          'id,user_id,date,type,updated_at,deleted_at,duration,start_time,color_level,breakthrough,photos',
          { count: 'exact' },
        )
        .eq('user_id', owner)
        .gte('date', year + '-01-01')
        .lte('date', year + '-12-31')
        .order('id')
        .range(start, end)
        .abortSignal(signal)
      return { data: data as Entry[] | null, count, error }
    },
    signal,
  )
}
