import { supabase } from './supabase'
import { addDays, parseLocalDate, toLocalISO, todayISO } from './queries'
import { exerciseStats, formatSet, weekStart, type SessionWithLogs } from './progress'
import { createNotification } from './notifications'

export type WeekPB = { name: string; set: string }

export type WeekSummary = {
  weekStart: string
  weekEnd: string
  scheduled: number
  due: number
  done: number
  upcoming: number
  percent: number | null
  prevPercent: number | null
  sets: number
  volume: number
  prs: WeekPB[]
}

export function thisWeekStart(): string {
  return weekStart(todayISO())
}

export function lastWeekStart(): string {
  return toLocalISO(addDays(parseLocalDate(thisWeekStart()), -7))
}

export function weekRangeLabel(start: string): string {
  const s = parseLocalDate(start)
  const e = addDays(s, 6)
  const month = (d: Date) => d.toLocaleDateString('en-ZA', { month: 'short' })
  return s.getMonth() === e.getMonth()
    ? `${s.getDate()}–${e.getDate()} ${month(e)}`
    : `${s.getDate()} ${month(s)} – ${e.getDate()} ${month(e)}`
}

function weekCounts(sessions: SessionWithLogs[], start: string) {
  const end = toLocalISO(addDays(parseLocalDate(start), 6))
  const today = todayISO()
  const inWeek = sessions.filter((s) => s.scheduled_date >= start && s.scheduled_date <= end)
  const due = inWeek.filter((s) => s.scheduled_date < today || s.status === 'completed')
  const done = due.filter((s) => s.status === 'completed')
  return { end, inWeek, due, done, percent: due.length ? Math.round((done.length / due.length) * 100) : null }
}

/** Workouts, sets, volume, consistency and personal bests for the week starting `start` (a Monday). */
export function summarizeWeek(sessions: SessionWithLogs[], start: string): WeekSummary {
  const { end, inWeek, due, done, percent } = weekCounts(sessions, start)
  const prev = weekCounts(sessions, toLocalISO(addDays(parseLocalDate(start), -7)))
  let sets = 0
  let volume = 0
  for (const s of done) {
    for (const log of s.session_logs || []) {
      if (!log.completed || !(log.reps ?? 0)) continue
      sets++
      volume += (Number(log.weight) || 0) * (log.reps ?? 0)
    }
  }
  const prs: WeekPB[] = []
  for (const stat of exerciseStats(sessions)) {
    const inRange = stat.records.filter((r) => r.date >= start && r.date <= end)
    if (inRange.length) prs.push({ name: stat.name, set: formatSet(inRange[inRange.length - 1]) })
  }
  return {
    weekStart: start,
    weekEnd: end,
    scheduled: inWeek.length,
    due: due.length,
    done: done.length,
    upcoming: inWeek.length - due.length,
    percent,
    prevPercent: prev.percent,
    sets,
    volume: Math.round(volume),
    prs,
  }
}

const sent = new Set<string>()

/** Sends one in-app weekly summary per user per week; safe to call on every load. */
export async function ensureWeeklySummaryNotification(userId: string, week: string, title: string, message: string) {
  const key = `${userId}:${week}`
  if (sent.has(key)) return
  sent.add(key)
  const { data } = await supabase
    .from('notifications')
    .select('id')
    .eq('user_id', userId)
    .eq('type', 'weekly_summary')
    .contains('metadata', { week_start: week })
    .limit(1)
  if (data?.length) return
  await createNotification(userId, 'weekly_summary', title, message, { week_start: week })
}
