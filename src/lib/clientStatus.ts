import { addDays, adherence, parseLocalDate, toLocalISO, todayISO } from './queries'
import { PROGRAMME_STATUS_LABEL, type ProgrammeView } from './programme'
import { coachingInsights, exerciseStats, formatKg, formatSet, personalRecords, type Insight, type PersonalRecord, type SessionWithLogs } from './progress'
import { checkinFlags, checkinTrendFlags, type WeeklyCheckin } from './checkins'
import { goalLabel, intakeFromGoalRow } from './intake'
import { summarizeWeek, thisWeekStart, type WeekSummary } from './weeklySummary'

/**
 * One set of rules for a trainer's view of a client, shared by Home, Clients, Client detail and Insights.
 * - Adherence: completed ÷ due scheduled workouts over the last 4 weeks (future workouts aren't due).
 * - Needs attention: falling behind on training (see coachingInsights) or an unresolved coaching action
 *   (a check-in waiting for a reply, a goal waiting for review). Missing measurements never count.
 * - Improving: a separate flag for better consistency or strength, so it can sit alongside any status.
 */
export type ClientStatus = 'attention' | 'on_track' | 'no_plan'

export const STATUS_LABEL: Record<ClientStatus, string> = {
  attention: 'Needs attention',
  on_track: 'On track',
  no_plan: 'No workouts scheduled',
}

export const STATUS_STYLE: Record<ClientStatus, string> = {
  attention: 'bg-[#fde3e6] text-[#f3263a]',
  on_track: 'bg-[#d6f0e3] text-[#075a38]',
  no_plan: 'bg-[#f1f5f9] text-[#64748b]',
}

export const IMPROVING_STYLE = 'bg-[#e0f2fb] text-[#1787c4]'

export const ADHERENCE_DAYS = 28
const INSIGHT_DAYS = 42

export type GoalInfo = { id: string; label: string; status: string; row: any }

export type AttentionReason = 'training' | 'checkin_review' | 'goal_review' | 'new_pb' | 'programme'

export type AttentionItem = {
  key: string
  clientId: string
  clientName: string
  phone: string | null
  reason: AttentionReason
  tone: 'alert' | 'action' | 'celebrate'
  title: string
  details: string
  to: string
  cta: string
}

export type ClientSnapshot = {
  id: string
  name: string
  avatarUrl: string | null
  phone: string | null
  startedAt: string | null
  goal: GoalInfo | null
  status: ClientStatus
  improving: boolean
  insights: Insight[]
  adherence: { done: number; due: number; percent: number | null }
  week: WeekSummary
  lastWorkout: string | null
  nextWorkout: string | null
  checkinToReview: WeeklyCheckin | null
  attention: AttentionItem[]
  programme: ProgrammeView | null
}

export const clientPath = (id: string, tab?: 'overview' | 'progress' | 'training' | 'checkins', extra = '') =>
  `/trainer/clients/${id}${tab ? `?tab=${tab}${extra}` : ''}`

/** Newest non-rejected goal row (rows newest first), matching fetchGoalHistory. */
export function activeGoal(rows: any[], adjustedGoal?: string | null): GoalInfo | null {
  const row = rows.find((g) => g.status !== 'rejected')
  if (!row) return null
  const primary = intakeFromGoalRow(row)?.primaryGoal
  const label = row.status === 'adjusted' && adjustedGoal ? adjustedGoal : primary ? goalLabel(primary) : row.goal || 'Goal'
  return { id: row.id, label, status: row.status, row }
}

export function goalStatusLabel(status: string): string {
  return status === 'pending' ? 'Goal awaiting review' : status === 'adjusted' ? 'Goal adjusted' : 'Goal confirmed'
}

/** "Today", "Yesterday", "Tomorrow" or "Mon 14 Dec". */
export function dayLabel(date: string): string {
  const today = todayISO()
  if (date === today) return 'Today'
  if (date === toLocalISO(addDays(new Date(), -1))) return 'Yesterday'
  if (date === toLocalISO(addDays(new Date(), 1))) return 'Tomorrow'
  return parseLocalDate(date).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' })
}

export function buildClientSnapshot(input: {
  id: string
  name: string
  avatarUrl?: string | null
  phone?: string | null
  startedAt?: string | null
  sessions: SessionWithLogs[]
  checkins: WeeklyCheckin[]
  goalRows: any[]
  /** The trainer's agreed goal (trainer_client_links.goals), shown when the goal was adjusted. */
  linkGoal?: string | null
  lastProgressLog: string | null
  programme?: ProgrammeView | null
}): ClientSnapshot {
  const { id, name, sessions } = input
  const phone = input.phone ?? null
  const today = todayISO()
  const goal = activeGoal(input.goalRows, input.linkGoal)
  const recent = sessions.filter((s) => s.scheduled_date >= toLocalISO(addDays(new Date(), -INSIGHT_DAYS)))
  const { status: perf, insights } = coachingInsights(recent, input.lastProgressLog)
  const week = summarizeWeek(sessions, thisWeekStart())
  const adh = adherence(sessions, toLocalISO(addDays(new Date(), -(ADHERENCE_DAYS - 1))))
  if (adh.percent !== null && adh.due >= 4 && adh.percent < 50 && !insights.some((i) => i.tone === 'behind')) {
    insights.unshift({ tone: 'behind', text: `Completed ${adh.percent}% of due workouts in the last 4 weeks` })
  }

  const lastWeek = toLocalISO(addDays(parseLocalDate(thisWeekStart()), -7))
  const reviewIndex = input.checkins.findIndex((c) => !c.trainer_reply && c.week_start >= lastWeek)
  const checkinToReview = reviewIndex >= 0 ? input.checkins[reviewIndex] : null

  const attention: AttentionItem[] = []
  const behind = insights.filter((i) => i.tone === 'behind')
  if (behind.length) {
    attention.push({
      key: `${id}:training`, clientId: id, clientName: name, phone, reason: 'training', tone: 'alert',
      title: 'Falling behind', details: behind[0].text, to: clientPath(id, 'training'), cta: 'View training',
    })
  }
  if (checkinToReview) {
    const flags = [...checkinFlags(checkinToReview), ...checkinTrendFlags(checkinToReview, input.checkins[reviewIndex + 1])]
    attention.push({
      key: `${id}:checkin`, clientId: id, clientName: name, phone, reason: 'checkin_review', tone: flags.length ? 'alert' : 'action',
      title: 'Check-in to review', details: flags.length ? flags.join(' · ') : 'Weekly check-in waiting for your reply',
      to: clientPath(id, 'checkins'), cta: 'Reply',
    })
  }
  if (goal?.status === 'pending') {
    attention.push({
      key: `${id}:goal`, clientId: id, clientName: name, phone, reason: 'goal_review', tone: 'action',
      title: 'Goal to approve', details: goal.label, to: '/trainer/insights#goal-reviews', cta: 'Review goal',
    })
  }
  const prog = input.programme ?? null
  if (prog && prog.status !== 'on_track') {
    const label = PROGRAMME_STATUS_LABEL[prog.status]
    attention.push({
      key: `${id}:programme`, clientId: id, clientName: name, phone, reason: 'programme',
      tone: prog.status === 'behind' ? 'alert' : prog.status === 'at_risk' ? 'action' : 'celebrate',
      title: `Goal ${label.toLowerCase()} · week ${prog.week} of ${prog.weeks}`,
      details: prog.overridden ? prog.overrideReason || label : prog.reasons[0] || label,
      to: clientPath(id, 'overview'), cta: prog.status === 'ahead' ? 'Congratulate' : 'Review programme',
    })
  }
  if (week.prs.length) {
    attention.push({
      key: `${id}:pb`, clientId: id, clientName: name, phone, reason: 'new_pb', tone: 'celebrate',
      title: week.prs.length === 1 ? 'New personal best' : `${week.prs.length} new personal bests`,
      details: week.prs.slice(0, 2).map((p) => `${p.name} ${p.set}`).join(', '),
      to: clientPath(id, 'progress'), cta: 'Congratulate',
    })
  }

  const needsAction = attention.some((a) => a.tone !== 'celebrate')
  const status: ClientStatus = needsAction ? 'attention' : perf === 'no_plan' ? 'no_plan' : 'on_track'
  const completed = sessions.filter((s) => s.status === 'completed').map((s) => (s.completed_at ? toLocalISO(new Date(s.completed_at)) : s.scheduled_date))

  return {
    id,
    name,
    avatarUrl: input.avatarUrl ?? null,
    phone,
    startedAt: input.startedAt ?? null,
    goal,
    status,
    improving: insights.some((i) => i.tone === 'improving'),
    insights,
    adherence: adh,
    week,
    lastWorkout: completed.sort().pop() ?? null,
    nextWorkout: sessions.filter((s) => s.scheduled_date >= today && s.status !== 'completed').map((s) => s.scheduled_date).sort()[0] ?? null,
    checkinToReview,
    attention,
    programme: prog,
  }
}

const TONE_ORDER = { alert: 0, action: 1, celebrate: 2 }
export function sortAttention(items: AttentionItem[]): AttentionItem[] {
  return [...items].sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone] || a.clientName.localeCompare(b.clientName))
}

export type StrengthGain = { clientId: string; clientName: string; exercise: string; from: string; to: string; gain: string }

/** Best improvement per exercise over the last `days`, heaviest relative gains first. */
export function strengthGains(clientId: string, clientName: string, sessions: SessionWithLogs[], days = 28): (StrengthGain & { score: number })[] {
  const since = toLocalISO(addDays(new Date(), -days))
  const out: (StrengthGain & { score: number })[] = []
  for (const stat of exerciseStats(sessions)) {
    const pts = stat.points.filter((p) => p.date >= since)
    if (pts.length < 2) continue
    const first = pts[0]
    const best = pts.reduce((b, p) => (p.weight > b.weight || (p.weight === b.weight && p.reps > b.reps) ? p : b), first)
    if (best.weight > first.weight && first.weight > 0) {
      out.push({ clientId, clientName, exercise: stat.name, from: formatSet(first), to: formatSet(best), gain: `+${formatKg(best.weight - first.weight)} kg`, score: (best.weight - first.weight) / first.weight })
    } else if (best.weight === 0 && first.weight === 0 && best.reps > first.reps) {
      out.push({ clientId, clientName, exercise: stat.name, from: formatSet(first), to: formatSet(best), gain: `+${best.reps - first.reps} reps`, score: (best.reps - first.reps) / Math.max(1, first.reps) })
    }
  }
  return out
}

export function recentRecords(sessions: SessionWithLogs[], days = 28): PersonalRecord[] {
  const since = toLocalISO(addDays(new Date(), -days))
  return personalRecords(sessions).filter((r) => r.date >= since)
}
