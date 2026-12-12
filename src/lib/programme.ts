import { supabase } from './supabase'
import { addDays, parseLocalDate, toLocalISO, todayISO } from './queries'
import { formatKg } from './progress'

/**
 * Goal programmes: a time-bound workout plan linked to the client's goal.
 * Programme completion (workouts done out of all scheduled) and goal progress (goal metrics)
 * are separate numbers. Status combines training adherence, milestones (planned vs actual)
 * and time through the programme; the trainer can override it with a reason.
 */

export type Phase = { name: string; from: number; to: number; focus?: string }

export type MilestoneMeasure = 'distance' | 'weight' | 'duration' | 'goal_metric' | 'workouts' | 'manual'

export type Milestone = {
  id?: string
  plan_id?: string
  week: number
  title: string
  measure: MilestoneMeasure
  exercise?: string | null
  metric_key?: string | null
  target?: number | null
  unit?: string | null
  lower_is_better?: boolean
  actual?: number | null
  actual_at?: string | null
}

export type ProgrammeStatus = 'on_track' | 'at_risk' | 'behind' | 'ahead'

export const PROGRAMME_STATUS_LABEL: Record<ProgrammeStatus, string> = {
  on_track: 'On track',
  at_risk: 'At risk',
  behind: 'Behind',
  ahead: 'Ahead of schedule',
}

export const PROGRAMME_STATUS_STYLE: Record<ProgrammeStatus, string> = {
  on_track: 'bg-[#dcf3e7] text-[#075a38]',
  at_risk: 'bg-[#fff4d6] text-[#a16207]',
  behind: 'bg-[#fde3e6] text-[#f3263a]',
  ahead: 'bg-[#e0f3fc] text-[#1787c4]',
}

export const MEASURE_LABEL: Record<MilestoneMeasure, string> = {
  distance: 'Longest distance',
  weight: 'Heaviest weight',
  duration: 'Longest time',
  goal_metric: 'Goal measurement',
  workouts: 'Workouts completed',
  manual: 'Recorded by trainer',
}

export const MEASURE_UNIT: Partial<Record<MilestoneMeasure, string>> = { distance: 'km', weight: 'kg', duration: 'min', workouts: 'workouts' }

export type MilestoneState = 'met' | 'early' | 'close' | 'missed' | 'upcoming'

export type MilestoneView = Milestone & { dueDate: string; value: number | null; state: MilestoneState }

type ProgLog = { exercise_name: string; reps: number | null; weight: number | null; distance_km?: number | null; duration_min?: number | null; completed: boolean }
export type ProgSession = { id: string; client_id: string; scheduled_date: string; status: string; completed_at: string | null; session_logs: ProgLog[] }
type Reading = { metric: string; value: number; date: string }

export type ProgrammeView = {
  plan: any
  weeks: number
  startDate: string
  endDate: string
  week: number
  started: boolean
  finished: boolean
  phase: Phase | null
  totalWorkouts: number
  completedWorkouts: number
  completionPct: number
  adherence: { done: number; due: number; percent: number | null }
  thisWeek: { done: number; planned: number }
  milestones: MilestoneView[]
  latestMilestone: MilestoneView | null
  nextMilestone: MilestoneView | null
  computed: ProgrammeStatus
  status: ProgrammeStatus
  overridden: boolean
  overrideReason: string | null
  reasons: string[]
  insight: string
}

export const milestoneDue = (startDate: string, week: number) => toLocalISO(addDays(parseLocalDate(startDate), week * 7 - 1))

export function formatValue(value: number | null | undefined, unit?: string | null) {
  if (value === null || value === undefined) return '—'
  const u = unit || ''
  return `${formatKg(value)}${u ? (u.startsWith('/') || u === '%' ? u : ` ${u}`) : ''}`
}

export function phaseFor(phases: Phase[] | null | undefined, week: number): Phase | null {
  return (phases || []).find((p) => week >= p.from && week <= p.to) || null
}

const norm = (s: string) => s.trim().toLowerCase()

const sessionDay = (s: ProgSession) => (s.completed_at ? toLocalISO(new Date(s.completed_at)) : s.scheduled_date)
const readingDay = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : toLocalISO(new Date(iso)))

/** Best result for a milestone, counting only results recorded on or before `until` when given. */
function milestoneValue(m: Milestone, allSessions: ProgSession[], allReadings: Reading[], until?: string): number | null {
  const sessions = until ? allSessions.filter((s) => sessionDay(s) <= until) : allSessions
  const readings = until ? allReadings.filter((r) => readingDay(r.date) <= until) : allReadings
  const manual = m.actual ?? null
  const manualInTime = manual !== null && (!until || !m.actual_at || readingDay(m.actual_at) <= until) ? manual : null
  if (m.measure === 'manual') return manualInTime
  if (m.measure === 'workouts') return sessions.filter((s) => s.status === 'completed').length
  if (m.measure === 'goal_metric') {
    const own = readings.filter((r) => r.metric === m.metric_key)
    return own.length ? own[own.length - 1].value : manualInTime
  }
  const field = m.measure === 'distance' ? 'distance_km' : m.measure === 'duration' ? 'duration_min' : 'weight'
  const want = m.exercise ? norm(m.exercise) : ''
  let best: number | null = null
  for (const s of sessions) {
    for (const l of s.session_logs || []) {
      if (!l.completed || (want && norm(l.exercise_name) !== want)) continue
      const v = Number((l as any)[field])
      if (!v) continue
      if (best === null || (m.lower_is_better ? v < best : v > best)) best = v
    }
  }
  return best ?? manualInTime
}

export function evaluateProgramme(plan: any, milestones: Milestone[], sessions: ProgSession[], readings: Reading[], today = todayISO()): ProgrammeView {
  const weeks = Number(plan.weeks) || 1
  const startDate: string = plan.start_date || today
  const endDate = toLocalISO(addDays(parseLocalDate(startDate), weeks * 7 - 1))
  const elapsedDays = Math.floor((parseLocalDate(today).getTime() - parseLocalDate(startDate).getTime()) / 86400000)
  const started = elapsedDays >= 0
  const finished = today > endDate
  const week = Math.min(weeks, Math.max(1, Math.floor(elapsedDays / 7) + 1))
  const phase = phaseFor(plan.phases, week)

  const completed = sessions.filter((s) => s.status === 'completed')
  const due = sessions.filter((s) => s.scheduled_date < today || s.status === 'completed')
  const weekStart = toLocalISO(addDays(parseLocalDate(startDate), (week - 1) * 7))
  const weekEnd = toLocalISO(addDays(parseLocalDate(weekStart), 6))
  const inWeek = sessions.filter((s) => s.scheduled_date >= weekStart && s.scheduled_date <= weekEnd)
  const lastWeekFrom = toLocalISO(addDays(parseLocalDate(today), -7))
  const missedRecently = sessions.filter((s) => s.status !== 'completed' && s.scheduled_date < today && s.scheduled_date >= lastWeekFrom).length

  const views: MilestoneView[] = [...milestones]
    .sort((a, b) => a.week - b.week)
    .map((m) => {
      const dueDate = milestoneDue(startDate, m.week)
      const target = m.target ?? null
      const meets = (v: number | null) => target !== null && v !== null && (m.lower_is_better ? v <= target : v >= target)
      const isDue = dueDate < today
      // Due milestones are judged on what was achieved by the due date; "early" means before the milestone's week.
      const value = milestoneValue(m, sessions, readings, isDue ? dueDate : undefined)
      const weekBefore = toLocalISO(addDays(parseLocalDate(dueDate), -7))
      const ratio = target === null || value === null || value === 0 ? 0 : m.lower_is_better ? target / value : value / target
      const state: MilestoneState = meets(value)
        ? !isDue || meets(milestoneValue(m, sessions, readings, weekBefore)) ? 'early' : 'met'
        : !isDue ? 'upcoming' : ratio >= 0.9 ? 'close' : 'missed'
      return { ...m, dueDate, value, state }
    })

  const adherencePct = due.length ? Math.round((completed.filter((s) => due.includes(s)).length / due.length) * 100) : null
  const reasons: string[] = []
  const missed = views.filter((v) => v.state === 'missed')
  const close = views.filter((v) => v.state === 'close')
  const early = views.filter((v) => v.state === 'early')
  let computed: ProgrammeStatus = 'on_track'
  if (!started) {
    reasons.push(`Starts ${startDate}`)
  } else {
    for (const m of missed) reasons.push(`Missed milestone: ${m.title} (${formatValue(m.value, m.unit)} of ${formatValue(m.target, m.unit)})`)
    if (adherencePct !== null && due.length >= 4 && adherencePct < 60) reasons.push(`Only ${adherencePct}% of workouts done`)
    if (reasons.length) computed = 'behind'
    else {
      for (const m of close) reasons.push(`Just short of milestone: ${m.title} (${formatValue(m.value, m.unit)} of ${formatValue(m.target, m.unit)})`)
      if (missedRecently >= 2) reasons.push(`Missed ${missedRecently} workouts in the last 7 days`)
      else if (adherencePct !== null && due.length >= 2 && adherencePct < 80) reasons.push(`${adherencePct}% of workouts done`)
      if (reasons.length) computed = 'at_risk'
      else if (early.length && (adherencePct === null || adherencePct >= 90)) {
        computed = 'ahead'
        for (const m of early) reasons.push(`Reached ${m.title} early`)
      } else {
        reasons.push(adherencePct !== null ? `${adherencePct}% of workouts done${views.some((v) => v.state === 'met') ? ', milestones met' : ''}` : 'Programme under way')
      }
    }
  }

  const override = plan.status_override as ProgrammeStatus | null
  const status = override || computed
  const latestMilestone = [...views].reverse().find((v) => v.state !== 'upcoming') || null
  const nextMilestone = views.find((v) => v.state === 'upcoming') || null

  const parts = [
    started ? `Week ${week} of ${weeks}${phase ? ` (${phase.name})` : ''}.` : `Starts ${startDate}.`,
    due.length ? `${completed.length} of ${sessions.length} programme workouts done, ${adherencePct}% of those due.` : '',
    latestMilestone ? `${latestMilestone.title}: ${formatValue(latestMilestone.value, latestMilestone.unit)} of ${formatValue(latestMilestone.target, latestMilestone.unit)} planned.` : '',
    nextMilestone ? `Next milestone: week ${nextMilestone.week}, ${nextMilestone.title}.` : '',
  ]

  return {
    plan,
    weeks,
    startDate,
    endDate,
    week,
    started,
    finished,
    phase,
    totalWorkouts: sessions.length,
    completedWorkouts: completed.length,
    completionPct: sessions.length ? Math.round((completed.length / sessions.length) * 100) : 0,
    adherence: { done: completed.filter((s) => due.includes(s)).length, due: due.length, percent: adherencePct },
    thisWeek: { done: inWeek.filter((s) => s.status === 'completed').length, planned: inWeek.length },
    milestones: views,
    latestMilestone,
    nextMilestone,
    computed,
    status,
    overridden: !!override,
    overrideReason: override ? plan.status_override_reason || null : null,
    reasons,
    insight: parts.filter(Boolean).join(' '),
  }
}

/** Latest active programme per client. Returns {} if the programme migration hasn't run yet. */
export async function fetchProgrammes(clientIds: string[]): Promise<Record<string, ProgrammeView>> {
  if (!clientIds.length) return {}
  const { data: plans, error } = await supabase
    .from('workout_plans')
    .select('*')
    .in('client_id', clientIds)
    .eq('status', 'active')
    .not('weeks', 'is', null)
    .not('start_date', 'is', null)
    .order('start_date', { ascending: false })
  if (error) {
    console.warn('Programmes unavailable:', error.message)
    return {}
  }
  const latest = new Map<string, any>()
  for (const p of plans || []) if (!latest.has(p.client_id)) latest.set(p.client_id, p)
  if (!latest.size) return {}
  const planIds = [...latest.values()].map((p) => p.id)

  const [{ data: days }, { data: ms }, { data: gm }, { data: meas }] = await Promise.all([
    supabase.from('plan_days').select('id, plan_id').in('plan_id', planIds),
    supabase.from('programme_milestones').select('*').in('plan_id', planIds),
    supabase.from('goal_metrics').select('client_id, metric, value, logged_at').in('client_id', [...latest.keys()]).order('logged_at'),
    supabase.from('measurements').select('client_id, body_weight, waist, logged_at').in('client_id', [...latest.keys()]).order('logged_at'),
  ])
  const dayPlan = new Map<string, string>((days || []).map((d) => [d.id, d.plan_id]))
  const sessions: (ProgSession & { plan_day_id: string })[] = []
  const dayIds = [...dayPlan.keys()]
  const PAGE = 500
  for (let i = 0; i < dayIds.length; i += 200) {
    for (let from = 0; ; from += PAGE) {
      const { data, error: sErr } = await supabase
        .from('workout_sessions')
        .select('id, client_id, plan_day_id, scheduled_date, status, completed_at, session_logs(exercise_name, reps, weight, distance_km, duration_min, completed)')
        .in('plan_day_id', dayIds.slice(i, i + 200))
        .order('scheduled_date')
        .order('id')
        .range(from, from + PAGE - 1)
      if (sErr) throw sErr
      sessions.push(...((data || []) as any))
      if (!data || data.length < PAGE) break
    }
  }

  const out: Record<string, ProgrammeView> = {}
  for (const [clientId, plan] of latest) {
    const readings: Reading[] = []
    for (const m of meas || []) {
      if (m.client_id !== clientId) continue
      if (m.body_weight !== null) readings.push({ metric: 'weight', value: Number(m.body_weight), date: m.logged_at })
      if (m.waist !== null) readings.push({ metric: 'waist', value: Number(m.waist), date: m.logged_at })
    }
    for (const g of gm || []) if (g.client_id === clientId) readings.push({ metric: g.metric, value: Number(g.value), date: g.logged_at })
    readings.sort((a, b) => a.date.localeCompare(b.date))
    const own = sessions.filter((s) => s.client_id === clientId && dayPlan.get(s.plan_day_id) === plan.id && s.scheduled_date >= plan.start_date)
    out[clientId] = evaluateProgramme(plan, (ms || []).filter((m) => m.plan_id === plan.id), own, readings)
  }
  return out
}

export async function fetchProgramme(clientId: string): Promise<ProgrammeView | null> {
  return (await fetchProgrammes([clientId]))[clientId] || null
}

export async function setStatusOverride(planId: string, status: ProgrammeStatus | null, reason: string | null) {
  const { error } = await supabase
    .from('workout_plans')
    .update({ status_override: status, status_override_reason: status ? reason : null, status_override_at: status ? new Date().toISOString() : null })
    .eq('id', planId)
  if (error) throw error
}

export async function recordMilestoneActual(id: string, actual: number | null) {
  const { error } = await supabase.from('programme_milestones').update({ actual, actual_at: actual === null ? null : new Date().toISOString() }).eq('id', id)
  if (error) throw error
}
