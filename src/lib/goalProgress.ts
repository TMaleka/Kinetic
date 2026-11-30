import { supabase } from './supabase'
import { fetchGoalHistory } from './activeGoal'
import { intakeFromGoalRow } from './intake'
import { metricsForGoal, progressPercent, type MetricDef } from './goalMetrics'

export type Point = { date: string; value: number }

export async function fetchGoalProgress(clientId: string) {
  const { active, since } = await fetchGoalHistory(clientId)
  const defs = metricsForGoal(active ? intakeFromGoalRow(active) : null, active || undefined)
  const [{ data: ms }, { data: gm, error: gmError }] = await Promise.all([
    supabase.from('measurements').select('logged_at, created_at, body_weight, waist').eq('client_id', clientId).order('logged_at').order('created_at'),
    supabase.from('goal_metrics').select('metric, value, logged_at, created_at').eq('client_id', clientId).order('logged_at').order('created_at'),
  ])
  if (gmError) console.error('goal_metrics unavailable:', gmError)
  const points: Record<string, Point[]> = {}
  const push = (k: string, date: string, v: unknown) => {
    if (v === null || v === undefined || (since && date < since)) return
    ;(points[k] ||= []).push({ date, value: Number(v) })
  }
  for (const m of ms || []) {
    push('weight', m.logged_at, m.body_weight)
    push('waist', m.logged_at, m.waist)
  }
  for (const g of gm || []) push(g.metric, g.logged_at, g.value)
  return { active, defs, points }
}

// The metric that best answers "how far am I from my goal": one with a target and readings first.
export function headlineMetric(defs: MetricDef[], points: Record<string, Point[]>) {
  const withLatest = defs.map((def) => {
    const pts = points[def.key] || []
    const latest = pts[pts.length - 1]?.value
    return { def, latest, pct: progressPercent(def, latest), count: pts.length }
  })
  return (
    withLatest.find((m) => m.def.target !== undefined && m.count > 0) ||
    withLatest.find((m) => m.def.target !== undefined) ||
    withLatest.find((m) => m.count > 0) ||
    withLatest[0] ||
    null
  )
}
