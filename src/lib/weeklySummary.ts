import { supabase } from './supabase'
import { addDays, isDue, parseLocalDate, toLocalISO, todayISO } from './queries'
import { exerciseHistory, formatSet, setBeats, topSet, weekStart, type SessionWithLogs } from './progress'
import { createNotification } from './notifications'
import type { DayMark } from './shareCard'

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
  const due = inWeek.filter((s) => isDue(s, today))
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
      if (!log.completed || !((log.reps ?? 0) > 0 || Number(log.distance_km) > 0 || Number(log.duration_min) > 0)) continue
      sets++
      volume += (Number(log.weight) || 0) * (log.reps ?? 0)
    }
  }
  // Records belong to the week the workout was scheduled in, even if it was finished late.
  const prMap = new Map<string, WeekPB>()
  const byCompletion = [...done].sort((a, b) => (a.completed_at || a.scheduled_date).localeCompare(b.completed_at || b.scheduled_date))
  for (const s of byCompletion) {
    const history = exerciseHistory(sessions, s.id, s.completed_at || s.scheduled_date)
    const byExercise = new Map<string, { name: string; logs: typeof s.session_logs }>()
    for (const log of s.session_logs || []) {
      const name = log.exercise_name.trim()
      const key = name.toLowerCase()
      if (!byExercise.has(key)) byExercise.set(key, { name, logs: [] })
      byExercise.get(key)!.logs.push(log)
    }
    for (const [key, { name, logs }] of byExercise) {
      const top = topSet(logs.filter((l) => l.completed))
      const prevBest = history.get(key)?.best
      if (top && prevBest && setBeats(top, prevBest)) prMap.set(key, { name, set: formatSet(top) })
    }
  }
  const prs = [...prMap.values()]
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

export type { DayMark }

/** One mark per day, Monday to Sunday, for the week starting `start`. */
export function weekDays(sessions: { status: string; scheduled_date: string }[], start: string): { date: string; mark: DayMark }[] {
  const today = todayISO()
  return Array.from({ length: 7 }, (_, i) => {
    const date = toLocalISO(addDays(parseLocalDate(start), i))
    const day = sessions.filter((s) => s.scheduled_date === date)
    const mark: DayMark = !day.length
      ? 'rest'
      : day.some((s) => s.status === 'completed')
        ? 'done'
        : date < today
          ? 'missed'
          : 'planned'
    return { date, mark }
  })
}
