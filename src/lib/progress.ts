import { supabase } from './supabase'
import { addDays, parseLocalDate, toLocalISO, todayISO } from './queries'

export type SetLog = {
  exercise_name: string
  set_number: number
  reps: number | null
  weight: number | null
  distance_km?: number | null
  duration_min?: number | null
  completed: boolean
}

export type SessionWithLogs = {
  id: string
  client_id: string
  title: string
  scheduled_date: string
  status: string
  completed_at: string | null
  session_logs: SetLog[]
}

export type BestSet = { weight: number; reps: number; date: string }

export type ExercisePoint = { date: string; weight: number; reps: number }

export type ExerciseStat = {
  name: string
  points: ExercisePoint[]
  first: BestSet
  best: BestSet
  latest: BestSet
  records: BestSet[]
}

export type WeekBucket = { weekStart: string; due: number; done: number }

const SESSION_FIELDS = 'id, client_id, title, scheduled_date, status, completed_at, session_logs(exercise_name, set_number, reps, weight, distance_km, duration_min, completed)'

export async function fetchSessionsWithLogs(clientIds: string[], sinceISO?: string): Promise<SessionWithLogs[]> {
  if (clientIds.length === 0) return []
  const PAGE = 1000
  const rows: SessionWithLogs[] = []
  for (let from = 0; ; from += PAGE) {
    let query = supabase
      .from('workout_sessions')
      .select(SESSION_FIELDS)
      .in('client_id', clientIds)
      .order('scheduled_date', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1)
    if (sinceISO) query = query.gte('scheduled_date', sinceISO)
    const { data, error } = await query
    if (error) throw error
    rows.push(...((data || []) as SessionWithLogs[]))
    if (!data || data.length < PAGE) return rows
  }
}

export function formatSet(set: { weight: number | null; reps: number | null }): string {
  const w = Number(set.weight) || 0
  const r = set.reps ?? 0
  return w > 0 ? `${formatKg(w)} kg × ${r}` : `${r} reps`
}

export function formatKg(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '')
}

/** A set beats the best when it is heavier, or the same weight for more reps. */
export function setBeats(set: { weight: number | null; reps: number | null }, best: { weight: number; reps: number } | null): boolean {
  const reps = set.reps ?? 0
  if (reps <= 0) return false
  if (!best) return true
  const w = Number(set.weight) || 0
  if (w > best.weight) return true
  return w === best.weight && reps > best.reps
}

export function topSet(sets: { weight: number | null; reps: number | null; completed?: boolean }[]): { weight: number; reps: number } | null {
  let best: { weight: number; reps: number } | null = null
  for (const s of sets) {
    if (s.completed === false) continue
    if (setBeats(s, best)) best = { weight: Number(s.weight) || 0, reps: s.reps ?? 0 }
  }
  return best
}

function sessionDate(s: SessionWithLogs): string {
  return s.completed_at ? toLocalISO(new Date(s.completed_at)) : s.scheduled_date
}

function completedSorted(sessions: SessionWithLogs[]): SessionWithLogs[] {
  return sessions
    .filter((s) => s.status === 'completed')
    .sort((a, b) => (a.completed_at || a.scheduled_date).localeCompare(b.completed_at || b.scheduled_date))
}

export function exerciseStats(sessions: SessionWithLogs[]): ExerciseStat[] {
  const map = new Map<string, ExerciseStat>()
  for (const s of completedSorted(sessions)) {
    const byExercise = new Map<string, { name: string; logs: SetLog[] }>()
    for (const log of s.session_logs || []) {
      const name = log.exercise_name.trim()
      const key = name.toLowerCase()
      if (!byExercise.has(key)) byExercise.set(key, { name, logs: [] })
      byExercise.get(key)!.logs.push(log)
    }
    const date = sessionDate(s)
    for (const [key, { name, logs }] of byExercise) {
      const top = topSet(logs)
      if (!top) continue
      const point = { date, ...top }
      const stat = map.get(key)
      if (!stat) {
        map.set(key, { name, points: [point], first: point, best: point, latest: point, records: [] })
        continue
      }
      stat.points.push(point)
      stat.latest = point
      if (setBeats(top, stat.best)) {
        stat.best = point
        stat.records.push(point)
      }
    }
  }
  return [...map.values()].sort((a, b) => b.points.length - a.points.length || a.name.localeCompare(b.name))
}

/**
 * Best set and most recent session per exercise, from sessions completed before `before`
 * (an ISO timestamp), so reopening an old workout compares it with what came before it.
 */
export function exerciseHistory(sessions: SessionWithLogs[], excludeSessionId?: string, before?: string) {
  const result = new Map<string, { best: { weight: number; reps: number }; last: SetLog[]; lastDate: string }>()
  for (const s of completedSorted(sessions)) {
    if (s.id === excludeSessionId) continue
    if (before && (s.completed_at || s.scheduled_date) >= before) continue
    const byExercise = new Map<string, SetLog[]>()
    for (const log of s.session_logs || []) {
      const key = log.exercise_name.trim().toLowerCase()
      if (!byExercise.has(key)) byExercise.set(key, [])
      byExercise.get(key)!.push(log)
    }
    for (const [key, logs] of byExercise) {
      const done = logs.filter((l) => l.completed).sort((a, b) => a.set_number - b.set_number)
      const top = topSet(done)
      if (!top) continue
      const prev = result.get(key)
      result.set(key, {
        best: prev && !setBeats(top, prev.best) ? prev.best : top,
        last: done,
        lastDate: sessionDate(s),
      })
    }
  }
  return result
}

export function weekStart(dateISO: string): string {
  const d = parseLocalDate(dateISO)
  const offset = (d.getDay() + 6) % 7
  return toLocalISO(addDays(d, -offset))
}

/** Weekly due vs completed counts from the first scheduled week up to this week. */
export function weeklyConsistency(sessions: SessionWithLogs[] | { status: string; scheduled_date: string }[]): WeekBucket[] {
  const today = todayISO()
  const due = (sessions as { status: string; scheduled_date: string }[]).filter(
    (s) => s.scheduled_date < today || s.status === 'completed',
  )
  if (due.length === 0) return []
  const buckets = new Map<string, WeekBucket>()
  let cursor = weekStart(due.reduce((min, s) => (s.scheduled_date < min ? s.scheduled_date : min), due[0].scheduled_date))
  const end = weekStart(today)
  while (cursor <= end) {
    buckets.set(cursor, { weekStart: cursor, due: 0, done: 0 })
    cursor = toLocalISO(addDays(parseLocalDate(cursor), 7))
  }
  for (const s of due) {
    const b = buckets.get(weekStart(s.scheduled_date))
    if (!b) continue
    b.due++
    if (s.status === 'completed') b.done++
  }
  return [...buckets.values()]
}

export function summarizeWeeks(weeks: WeekBucket[]): { perWeek: number; percent: number } | null {
  const due = weeks.reduce((n, w) => n + w.due, 0)
  if (weeks.length === 0 || due === 0) return null
  const done = weeks.reduce((n, w) => n + w.done, 0)
  return { perWeek: done / weeks.length, percent: Math.round((done / due) * 100) }
}

export type InsightTone = 'behind' | 'improving' | 'info'
export type Insight = { tone: InsightTone; text: string }
export type ClientStatus = 'on_track' | 'behind' | 'improving' | 'no_plan'

/** Simple, explainable rules over recorded data. */
export function coachingInsights(
  sessions: SessionWithLogs[],
  lastProgressLog: string | null,
): { status: ClientStatus; insights: Insight[] } {
  const today = todayISO()
  const insights: Insight[] = []
  const thisWeek = weekStart(today)

  const missedThisWeek = sessions.filter(
    (s) => s.scheduled_date >= thisWeek && s.scheduled_date < today && s.status !== 'completed',
  ).length
  if (missedThisWeek >= 2) insights.push({ tone: 'behind', text: `Missed ${missedThisWeek} scheduled workouts this week` })

  const weeks = weeklyConsistency(sessions)
  const recent = summarizeWeeks(weeks.slice(-2))
  const before = summarizeWeeks(weeks.slice(-4, -2))
  const recentDue = weeks.slice(-2).reduce((n, w) => n + w.due, 0)
  if (recent && recentDue >= 2 && recent.percent < 50 && missedThisWeek < 2) {
    insights.push({ tone: 'behind', text: `Completed ${recent.percent}% of workouts in the last 2 weeks` })
  }
  if (recent && before && recent.percent - before.percent >= 25) {
    insights.push({ tone: 'improving', text: `Consistency up from ${before.percent}% to ${recent.percent}%` })
  }

  const lastDone = sessions.filter((s) => s.status === 'completed').map(sessionDate).sort().pop()
  const hadDue = sessions.some((s) => s.scheduled_date < today)
  if (hadDue) {
    const since = lastDone ?? sessions[0].scheduled_date
    const days = Math.round((parseLocalDate(today).getTime() - parseLocalDate(since).getTime()) / 86400000)
    if (days >= 10) insights.push({ tone: 'behind', text: lastDone ? `No workout logged for ${days} days` : 'Has not completed a workout yet' })
  }

  const windowStart = toLocalISO(addDays(parseLocalDate(today), -28))
  for (const stat of exerciseStats(sessions)) {
    const pts = stat.points.filter((p) => p.date >= windowStart)
    if (pts.length < 2) continue
    const first = pts[0]
    const best = pts.reduce((b, p) => (setBeats(p, b) ? p : b), first)
    if (first.weight > 0 && best.weight - first.weight >= Math.max(2.5, first.weight * 0.05)) {
      const weeksSpan = Math.max(1, Math.round((parseLocalDate(best.date).getTime() - parseLocalDate(first.date).getTime()) / (7 * 86400000)))
      insights.push({ tone: 'improving', text: `${stat.name} up ${formatKg(best.weight - first.weight)} kg over ${weeksSpan} week${weeksSpan === 1 ? '' : 's'}` })
    } else if (first.weight === 0 && best.weight === 0 && best.reps - first.reps >= 3) {
      insights.push({ tone: 'improving', text: `${stat.name} up ${best.reps - first.reps} reps in 4 weeks` })
    }
  }

  if (lastProgressLog) {
    const days = Math.round((parseLocalDate(today).getTime() - parseLocalDate(lastProgressLog).getTime()) / 86400000)
    if (days >= 21) insights.push({ tone: 'info', text: `No progress measurements for ${Math.floor(days / 7)} weeks` })
  }

  let status: ClientStatus
  if (sessions.length === 0) status = 'no_plan'
  else if (insights.some((i) => i.tone === 'behind')) status = 'behind'
  else if (insights.some((i) => i.tone === 'improving')) status = 'improving'
  else status = 'on_track'

  insights.sort((a, b) => (a.tone === 'behind' ? -1 : 0) - (b.tone === 'behind' ? -1 : 0))
  return { status, insights }
}

export type PersonalRecord = { name: string; date: string; set: BestSet; previous: BestSet }

/** Every time a client beat their previous best on an exercise, newest first. */
export function personalRecords(sessions: SessionWithLogs[]): PersonalRecord[] {
  const out: PersonalRecord[] = []
  for (const stat of exerciseStats(sessions)) {
    let best = stat.points[0]
    for (const p of stat.points.slice(1)) {
      if (setBeats(p, best)) {
        out.push({ name: stat.name, date: p.date, set: p, previous: best })
        best = p
      }
    }
  }
  // Reverse first so same-day records keep the later one on top after the stable sort.
  return out.reverse().sort((a, b) => b.date.localeCompare(a.date))
}

/** "+16.7%" for a heavier lift, "+2 reps" for more reps at the same weight. */
export function recordGain(r: { set: { weight: number; reps: number }; previous: { weight: number; reps: number } }): string {
  if (r.previous.weight > 0 && r.set.weight > r.previous.weight) {
    return `+${(((r.set.weight - r.previous.weight) / r.previous.weight) * 100).toFixed(1).replace(/\.0$/, '')}%`
  }
  if (r.set.weight > r.previous.weight) return `+${formatKg(r.set.weight - r.previous.weight)} kg`
  const reps = r.set.reps - r.previous.reps
  return `+${reps} rep${reps === 1 ? '' : 's'}`
}
