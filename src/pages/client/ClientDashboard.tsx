import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Calendar, Check, ChevronRight, Dumbbell, Flame, MessageCircle, Play, Share2, Target, Trophy } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { Spinner } from '../../components/ui'
import { ShareModal, type ShareRequest } from '../../components/ShareModal'
import { todayISO, computeStreak, formatDate, formatRelative, parseLocalDate } from '../../lib/queries'
import { fetchCheckins, weekStartISO, type WeeklyCheckin } from '../../lib/checkins'
import { ensureClientReminders } from '../../lib/reminders'
import { sendClientWeeklyRecap } from '../../components/WeeklySummary'
import { exerciseHistory, fetchSessionsWithLogs, formatKg, formatSet, personalRecords, recordGain, setBeats, topSet, type PersonalRecord, type SessionWithLogs } from '../../lib/progress'
import { summarizeWeek, thisWeekStart, weekDays, weekRangeLabel, type DayMark, type WeekSummary } from '../../lib/weeklySummary'
import { fetchGoalProgress, headlineMetric } from '../../lib/goalProgress'
import { fetchProgramme, PROGRAMME_STATUS_LABEL, PROGRAMME_STATUS_STYLE, type ProgrammeView } from '../../lib/programme'
import { intakeFromGoalRow, goalLabel, type IntakeDetails } from '../../lib/intake'
import type { MetricDef } from '../../lib/goalMetrics'
import { pbShare, weekShare, workoutShare } from '../../lib/shareCard'

type Headline = { def: MetricDef; latest?: number; pct: number | null; count: number } | null

type CoachNote = { text: string; at: string; to: string; about: string }

type HomeData = {
  today: SessionWithLogs | null
  exerciseCount: number
  next: SessionWithLogs | null
  streak: number
  sets: number
  volume: number
  prs: number
  hasTrainer: boolean
  checkin: WeeklyCheckin | null | undefined
  week: WeekSummary
  days: { date: string; mark: DayMark }[]
  record: PersonalRecord | null
  goal: any
  programme: ProgrammeView | null
  details: Partial<IntakeDetails> | null
  headline: Headline
  note: CoachNote | null
}

function sessionStats(s: SessionWithLogs, all: SessionWithLogs[]) {
  let sets = 0
  let volume = 0
  const byExercise = new Map<string, SessionWithLogs['session_logs']>()
  for (const log of s.session_logs || []) {
    if (log.completed && ((log.reps ?? 0) > 0 || Number(log.distance_km) > 0 || Number(log.duration_min) > 0)) {
      sets++
      volume += (Number(log.weight) || 0) * (log.reps ?? 0)
    }
    const key = log.exercise_name.trim().toLowerCase()
    if (!byExercise.has(key)) byExercise.set(key, [])
    byExercise.get(key)!.push(log)
  }
  const history = exerciseHistory(all, s.id, s.completed_at || s.scheduled_date)
  let prs = 0
  for (const [key, logs] of byExercise) {
    const top = topSet(logs.filter((l) => l.completed))
    const prev = history.get(key)?.best
    if (top && prev && setBeats(top, prev)) prs++
  }
  return { sets, volume: Math.round(volume), prs }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-[#e3eff6] py-5 last:border-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[.14em] text-[#64748b]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function SectionLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="flex items-center gap-0.5 text-xs font-semibold text-[#1787c4] hover:underline">
      {children}<ChevronRight className="size-3.5" />
    </Link>
  )
}

function ShareButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} className="flex items-center gap-1.5 rounded-full bg-[#e0f3fc] px-3 py-1.5 text-xs font-semibold text-[#1787c4] hover:bg-[#cdeafa]">
      <Share2 className="size-3.5" />{label}
    </button>
  )
}

function TodayHero({ d, onShare }: { d: HomeData; onShare: () => void }) {
  const navigate = useNavigate()
  const s = d.today
  const done = s?.status === 'completed'
  const started = !!s?.session_logs?.some((l) => l.completed)
  const dateLabel = new Date().toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-[#0f2a3a] via-[#0e4f78] to-[#1787c4] px-5 pb-6 pt-5 text-white sm:px-8">
      <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-[#28a9e8]/30 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-20 -left-10 size-56 rounded-full bg-[#68d6e8]/20 blur-2xl" />
      <div className="relative mx-auto max-w-xl">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#68d6e8]">{dateLabel}</p>
          {d.streak > 0 && (
            <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/10 px-3 py-1 text-xs font-semibold" aria-label="Current streak">
              <Flame className="size-3.5 text-[#ff8a3d]" />{d.streak}-day streak
            </span>
          )}
        </div>

        {s && done ? (
          <div className="mt-4">
            <div className="flex items-center gap-4">
              <div className="grid size-14 shrink-0 place-items-center rounded-full bg-[#68d6e8] text-[#0f2a3a] animate-pop">
                <Check className="size-8" strokeWidth={3} />
              </div>
              <div className="min-w-0">
                <p className="font-display text-2xl font-bold tracking-tight">Workout completed</p>
                <p className="truncate text-sm text-white/75">{s.title}</p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white/10 py-2.5"><p className="font-display text-xl font-bold">{d.sets}</p><p className="text-[10px] uppercase tracking-wider text-white/70">Sets</p></div>
              <div className="rounded-xl bg-white/10 py-2.5"><p className="font-display text-xl font-bold">{d.volume > 0 ? formatKg(d.volume) : '—'}</p><p className="text-[10px] uppercase tracking-wider text-white/70">Kg lifted</p></div>
              <div className={`rounded-xl py-2.5 ${d.prs > 0 ? 'bg-[#28a9e8]' : 'bg-white/10'}`}><p className="font-display text-xl font-bold">{d.prs}</p><p className="text-[10px] uppercase tracking-wider text-white/80">New PBs</p></div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button onClick={onShare} className="flex items-center justify-center gap-2 rounded-2xl bg-[#28a9e8] py-3.5 text-sm font-bold text-white hover:bg-[#1787c4]">
                <Share2 className="size-4" />Share workout
              </button>
              <button onClick={() => navigate(`/app/workouts/${s.id}`)} className="rounded-2xl bg-white/10 py-3.5 text-sm font-semibold text-white hover:bg-white/20">
                View workout
              </button>
            </div>
          </div>
        ) : s ? (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-[.14em] text-white/60">Today's plan</p>
            <div className="mt-1 flex items-center gap-3">
              <Dumbbell className="size-7 shrink-0 text-[#68d6e8]" />
              <p className="font-display text-2xl font-bold leading-tight tracking-tight">{s.title}</p>
            </div>
            <p className="mt-1 text-sm text-white/75">
              {d.exerciseCount > 0 ? `${plural(d.exerciseCount, 'exercise')} · ` : ''}
              {started ? 'In progress' : 'Not started'}
            </p>
            <button onClick={() => navigate(`/app/workouts/${s.id}`)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#28a9e8] py-3.5 text-base font-bold text-white shadow-lg shadow-[#28a9e8]/30 hover:bg-[#1787c4]">
              <Play className="size-5" fill="currentColor" />{started ? 'Continue workout' : 'Start workout'}
            </button>
          </div>
        ) : (
          <div className="mt-4">
            <div className="flex items-center gap-3">
              <Calendar className="size-7 shrink-0 text-[#68d6e8]" />
              <p className="font-display text-2xl font-bold tracking-tight">Rest day</p>
            </div>
            <p className="mt-1 text-sm text-white/75">
              {d.next
                ? `Next up: ${d.next.title}, ${formatDate(d.next.scheduled_date)}.`
                : d.hasTrainer
                  ? 'Your workouts appear here once your trainer assigns a plan.'
                  : 'Connect with a trainer to get your workouts.'}
            </p>
            {d.hasTrainer ? (
              <button onClick={() => navigate('/app/workouts')} className="mt-4 w-full rounded-2xl bg-white/10 py-3.5 text-sm font-semibold text-white hover:bg-white/20">
                See my schedule
              </button>
            ) : (
              <button onClick={() => navigate('/app/profile')} className="mt-4 w-full rounded-2xl bg-[#28a9e8] py-3.5 text-sm font-bold text-white hover:bg-[#1787c4]">
                View invitations
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

function YourDay({ d }: { d: HomeData }) {
  const s = d.today
  const items: { label: string; status: string; done: boolean; to: string }[] = []
  if (s) {
    const done = s.status === 'completed'
    const started = !!s.session_logs?.some((l) => l.completed)
    items.push({ label: 'Workout', status: done ? 'Done' : started ? 'In progress' : 'Not started', done, to: `/app/workouts/${s.id}` })
  }
  if (d.hasTrainer && d.checkin !== undefined) {
    items.push({ label: 'Weekly check-in', status: d.checkin ? 'Done this week' : 'Due', done: !!d.checkin, to: '/app/checkin' })
  }
  if (!items.length) return null
  const doneCount = items.filter((i) => i.done).length

  return (
    <Section title="Your day" action={<span className="text-xs font-semibold text-[#075a38]">{doneCount} of {items.length} done</span>}>
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.label}>
            <Link to={i.to} className="flex items-center gap-3 rounded-xl px-1 py-1.5 hover:bg-[#f7fbfd]">
              <span className={`grid size-6 shrink-0 place-items-center rounded-full ${i.done ? 'bg-[#075a38] text-white' : 'border-2 border-[#cfe0ea]'}`}>
                {i.done && <Check className="size-3.5" strokeWidth={3} />}
              </span>
              <span className="flex-1 text-sm font-semibold text-[#0f2a3a]">{i.label}</span>
              <span className={`text-xs font-semibold ${i.done ? 'text-[#075a38]' : i.status === 'Due' ? 'text-[#f3263a]' : 'text-[#64748b]'}`}>{i.status}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  )
}

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const DAY_STYLE: Record<DayMark, string> = {
  done: 'bg-[#28A9E8] text-white',
  missed: 'border-2 border-[#f3263a]/50 text-[#f3263a]',
  planned: 'border-2 border-[#cfe0ea] text-[#64748b]',
  rest: 'bg-[#f1f5f9] text-[#cbd5e1]',
}

function ThisWeek({ d, onShare }: { d: HomeData; onShare: () => void }) {
  const w = d.week
  if (w.scheduled === 0 && w.done === 0) return null
  const missed = w.due - w.done
  const remaining = w.scheduled - w.due
  const today = todayISO()
  const line =
    remaining > 0
      ? `${plural(remaining, 'planned workout')} to go${missed > 0 ? ` · ${missed} missed` : ''}.`
      : missed > 0
        ? `${missed} missed this week.`
        : 'Every planned workout done this week.'

  return (
    <Section title="This week" action={w.done > 0 ? <ShareButton onClick={onShare} label="Share my week" /> : <SectionLink to="/app/progress">Details</SectionLink>}>
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="font-display text-3xl font-bold text-[#0f2a3a]">
            {w.done} <span className="text-lg text-[#94a3b8]">/ {w.scheduled}</span>
          </p>
          <p className="text-xs text-[#64748b]">workouts completed</p>
        </div>
        {w.percent !== null && (
          <div className="text-right">
            <p className="font-display text-3xl font-bold text-[#1787c4]">{w.percent}%</p>
            <p className="text-xs text-[#64748b]">consistency{remaining > 0 ? ' so far' : ''}</p>
          </div>
        )}
      </div>
      <div className="mt-4 flex justify-between gap-1">
        {d.days.map((day, i) => (
          <div key={day.date} className="flex flex-col items-center gap-1">
            <span className={`grid size-8 place-items-center rounded-full text-[11px] font-bold ${DAY_STYLE[day.mark]} ${day.date === today ? 'ring-2 ring-[#0f2a3a] ring-offset-2' : ''}`}>
              {day.mark === 'done' ? <Check className="size-4" strokeWidth={3} /> : DAY_LETTERS[i]}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-[#64748b]">{line}</p>
    </Section>
  )
}

function LatestAchievement({ d, onShare }: { d: HomeData; onShare: () => void }) {
  const r = d.record
  if (!r) return null
  return (
    <Section title="Latest achievement" action={<ShareButton onClick={onShare} label="Share" />}>
      <div className="flex items-center gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-full bg-[#e0f3fc] text-[#1787c4]"><Trophy className="size-5" /></div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-[#1787c4]">New personal best · {dayLabel(r.date)}</p>
          <p className="truncate font-display text-lg font-semibold text-[#0f2a3a]">{r.name}</p>
          <p className="text-sm text-[#0f2a3a]"><b>{formatSet(r.set)}</b> <span className="text-xs text-[#64748b]">· up from {formatSet(r.previous)}</span></p>
        </div>
        <span className="shrink-0 rounded-full bg-[#d6f0e3] px-2.5 py-1 text-xs font-bold text-[#075a38]">{recordGain(r)}</span>
      </div>
    </Section>
  )
}

function YourGoal({ d }: { d: HomeData }) {
  const navigate = useNavigate()
  const goal = d.goal
  if (!goal) {
    return (
      <Section title="Your goal">
        <p className="text-sm text-[#64748b]">Set one main goal with a target and a deadline. Your trainer will plan around it.</p>
        <button onClick={() => navigate('/app/goals/edit')} className="btn-primary mt-3 w-full py-3">Set my goal</button>
      </Section>
    )
  }
  const h = d.headline
  const unit = h?.def.unit || ''
  const fmt = (v: number) => `${formatKg(v)}${unit.startsWith('/') ? unit : ` ${unit}`}`
  const reached = !!h && h.latest !== undefined && h.def.target !== undefined && (h.def.lowerIsBetter ? h.latest <= h.def.target : h.latest >= h.def.target)
  const toGo = h && h.latest !== undefined && h.def.target !== undefined && !reached ? Math.abs(h.def.target - h.latest) : null
  const deadline = d.details?.targetDate || goal.target_date
  const daysLeft = deadline ? Math.ceil((new Date(deadline).getTime() - Date.now()) / 86400000) : null
  const cells = [
    h?.def.baseline !== undefined && { label: 'Start', value: fmt(h.def.baseline) },
    h?.latest !== undefined && { label: 'Now', value: fmt(h.latest) },
    h?.def.target !== undefined && { label: 'Target', value: fmt(h.def.target) },
    toGo !== null && { label: 'To go', value: fmt(toGo) },
  ].filter(Boolean) as { label: string; value: string }[]

  return (
    <Section title="Your goal" action={<SectionLink to="/app/goals">View goal</SectionLink>}>
      <div className="flex items-start gap-3">
        <Target className="mt-0.5 size-5 shrink-0 text-[#28A9E8]" />
        <div className="min-w-0">
          <p className="font-display text-lg font-semibold leading-snug text-[#0f2a3a]">{goal.goal}</p>
          <p className="text-xs text-[#64748b]">
            {[d.details?.primaryGoal && goalLabel(d.details.primaryGoal), h?.def.label, daysLeft !== null && (daysLeft >= 0 ? `${plural(daysLeft, 'day')} to go` : 'Past the deadline')]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>
      {d.programme && (
        <div className="mt-3 rounded-xl bg-[#f7fbfd] p-3 text-xs text-[#475569]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#0f2a3a]">{d.programme.started ? `Week ${d.programme.week} of ${d.programme.weeks}` : `${d.programme.weeks}-week programme`}{d.programme.phase ? ` · ${d.programme.phase.name}` : ''}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${PROGRAMME_STATUS_STYLE[d.programme.status]}`}>{PROGRAMME_STATUS_LABEL[d.programme.status]}</span>
          </div>
          <p className="mt-1">{d.programme.completionPct}% of programme done · {d.programme.thisWeek.done}/{d.programme.thisWeek.planned} this week</p>
          {d.programme.nextMilestone && <p className="mt-1">Next milestone, week {d.programme.nextMilestone.week}: <b className="text-[#0f2a3a]">{d.programme.nextMilestone.title}</b></p>}
        </div>
      )}
      {cells.length > 0 && (
        <div className="mt-3 grid gap-2 text-center" style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}>
          {cells.map((c) => (
            <div key={c.label} className={`rounded-xl py-2 ${c.label === 'Now' ? 'bg-[#e0f3fc]' : c.label === 'Target' ? 'bg-[#d6f0e3]' : 'bg-[#f7fbfd]'}`}>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748b]">{c.label}</p>
              <p className="text-sm font-bold text-[#0f2a3a]">{c.value}</p>
            </div>
          ))}
        </div>
      )}
      {reached ? (
        <p className="mt-3 text-sm font-semibold text-[#075a38]">Target reached. Talk to your trainer about what's next.</p>
      ) : h?.pct !== null && h?.pct !== undefined ? (
        <div className="mt-3">
          <div className="h-2 rounded-full bg-[#e0f3fc]"><div className="h-2 rounded-full bg-gradient-to-r from-[#68d6e8] to-[#28a9e8]" style={{ width: `${h.pct}%` }} /></div>
          <p className="mt-1 text-xs text-[#64748b]">{h.pct}% of the way there</p>
        </div>
      ) : h && h.count === 0 ? (
        <p className="mt-3 text-xs text-[#64748b]">Log your first reading to see how far you are from your goal.</p>
      ) : null}
      <button onClick={() => navigate(h ? `/app/progress?log=${encodeURIComponent(h.def.key)}` : '/app/progress')} className="btn-secondary mt-3 w-full py-2.5">
        Log progress
      </button>
    </Section>
  )
}

function CoachsNote({ d }: { d: HomeData }) {
  if (!d.hasTrainer) return null
  const n = d.note
  return (
    <Section title="Coach's note">
      {n ? (
        <Link to={n.to} className="block rounded-xl bg-[#eef7fc] p-4 hover:bg-[#e0f3fc]">
          <MessageCircle className="mb-2 size-4 text-[#1787c4]" />
          <p className="line-clamp-4 whitespace-pre-line text-sm text-[#0f2a3a]">“{n.text}”</p>
          <p className="mt-2 text-xs text-[#64748b]">On {n.about} · {formatRelative(n.at)}</p>
        </Link>
      ) : (
        <p className="text-sm text-[#64748b]">Feedback from your trainer on your workouts and check-ins will show here.</p>
      )}
    </Section>
  )
}

async function fetchCoachNote(clientId: string, checkins: WeeklyCheckin[] | null): Promise<CoachNote | null> {
  const { data, error } = await supabase
    .from('workout_sessions')
    .select('id, title, trainer_feedback, feedback_at')
    .eq('client_id', clientId)
    .not('trainer_feedback', 'is', null)
    .order('feedback_at', { ascending: false })
    .limit(1)
  if (error) console.error('Workout feedback unavailable:', error)
  const fb = !error && data?.[0]?.trainer_feedback ? data[0] : null
  const reply = (checkins || [])
    .filter((c) => c.trainer_reply && c.replied_at)
    .sort((a, b) => b.replied_at!.localeCompare(a.replied_at!))[0]
  const notes: CoachNote[] = []
  if (fb) notes.push({ text: fb.trainer_feedback, at: fb.feedback_at, to: `/app/workouts/${fb.id}`, about: fb.title })
  if (reply) notes.push({ text: reply.trainer_reply!, at: reply.replied_at!, to: '/app/checkin', about: 'your check-in' })
  return notes.sort((a, b) => (b.at || '').localeCompare(a.at || ''))[0] || null
}

export function ClientDashboard() {
  const { profile } = useAuth()
  const [data, setData] = useState<HomeData | null>(null)
  const [error, setError] = useState('')
  const [share, setShare] = useState<ShareRequest | null>(null)

  useEffect(() => {
    if (profile) load()
  }, [profile])

  const load = async () => {
    if (!profile) return
    setError('')
    try {
      const today = todayISO()
      const [rows, { data: links }, goalProgress, programme] = await Promise.all([
        fetchSessionsWithLogs([profile.id]),
        supabase.from('trainer_client_links').select('trainer_id').eq('client_id', profile.id).eq('status', 'active'),
        fetchGoalProgress(profile.id).catch((err) => {
          console.error('Failed to load goal progress:', err)
          return null
        }),
        fetchProgramme(profile.id).catch((err) => {
          console.error('Failed to load programme:', err)
          return null
        }),
      ])
      sendClientWeeklyRecap(profile.id, rows)

      const todays = rows.filter((s) => s.scheduled_date === today)
      const localDay = (iso: string) => {
        const t = new Date(iso)
        return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
      }
      const doneToday = rows
        .filter((s) => s.status === 'completed' && s.completed_at && localDay(s.completed_at) === today)
        .sort((a, b) => (a.completed_at! < b.completed_at! ? -1 : 1))
      const todaySession =
        todays.find((s) => s.status !== 'completed') || doneToday[doneToday.length - 1] || todays[todays.length - 1] || null
      const next = rows.find((s) => s.scheduled_date > today && s.status !== 'completed') || null
      const streak = computeStreak(rows.filter((s) => s.scheduled_date <= today))
      const stats = todaySession?.status === 'completed' ? sessionStats(todaySession, rows) : { sets: 0, volume: 0, prs: 0 }

      let exerciseCount = new Set((todaySession?.session_logs || []).map((l) => l.exercise_name.trim().toLowerCase())).size
      if (todaySession && !exerciseCount) {
        const { data: ws } = await supabase.from('workout_sessions').select('plan_day_id').eq('id', todaySession.id).maybeSingle()
        if (ws?.plan_day_id) {
          const { count } = await supabase.from('plan_exercises').select('id', { count: 'exact', head: true }).eq('plan_day_id', ws.plan_day_id)
          exerciseCount = count || 0
        }
      }

      const weekStart = weekStartISO()
      let checkins: WeeklyCheckin[] | null = null
      let checkin: WeeklyCheckin | null | undefined
      try {
        checkins = await fetchCheckins([profile.id], 6)
        checkin = checkins === null ? undefined : checkins.find((r) => r.week_start === weekStart) ?? null
      } catch (err) {
        console.error(err)
      }
      ensureClientReminders(profile.id, checkin === undefined ? null : weekStart, checkin === undefined ? null : !!checkin).catch((err) =>
        console.error('Reminders failed:', err),
      )
      const note = await fetchCoachNote(profile.id, checkins).catch((err) => {
        console.error(err)
        return null
      })

      const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
      const record = personalRecords(rows).find((r) => r.date >= monthAgo) || null
      const thisWeek = thisWeekStart()
      const goal = goalProgress?.active || null
      setData({
        today: todaySession,
        exerciseCount,
        next,
        streak,
        ...stats,
        hasTrainer: !!links?.length,
        checkin,
        week: summarizeWeek(rows, thisWeek),
        days: weekDays(rows, thisWeek),
        record,
        goal,
        programme,
        details: goal ? intakeFromGoalRow(goal) : null,
        headline: goalProgress ? headlineMetric(goalProgress.defs, goalProgress.points) : null,
        note,
      })
    } catch (err) {
      console.error(err)
      setError('Failed to load your home screen. Please try again.')
    }
  }

  if (error) {
    return (
      <div className="flex flex-col items-center px-5 py-20 text-center">
        <p className="mb-4 rounded-lg bg-[#fde3e6] px-4 py-3 text-sm text-[#f3263a]">{error}</p>
        <button onClick={load} className="btn-primary">Retry</button>
      </div>
    )
  }

  if (!data) return <div className="flex justify-center py-24"><Spinner size={40} /></div>

  const shareWorkout = () =>
    data.today &&
    setShare(
      workoutShare({
        title: data.today.title,
        when: data.today.completed_at || Date.now(),
        sets: data.sets,
        volume: data.volume,
        streak: data.streak,
        prs: data.prs,
      }),
    )
  const shareWeek = () =>
    setShare(
      weekShare({
        rangeLabel: weekRangeLabel(data.week.weekStart),
        weekStart: data.week.weekStart,
        done: data.week.done,
        planned: data.week.scheduled,
        percent: data.week.percent,
        days: data.days.map((x) => x.mark),
        sets: data.week.sets,
        volume: data.week.volume,
        prs: data.week.prs.length,
      }),
    )
  const shareRecord = () =>
    data.record &&
    setShare(
      pbShare({
        exercise: data.record.name,
        date: data.record.date,
        now: formatSet(data.record.set),
        before: formatSet(data.record.previous),
        gain: recordGain(data.record),
      }),
    )

  return (
    <div className="w-full pb-8">
      <TodayHero d={data} onShare={shareWorkout} />
      <div className="mx-auto max-w-xl px-5 sm:px-8">
        <YourDay d={data} />
        <ThisWeek d={data} onShare={shareWeek} />
        <LatestAchievement d={data} onShare={shareRecord} />
        <YourGoal d={data} />
        <CoachsNote d={data} />
      </div>
      <ShareModal request={share} onClose={() => setShare(null)} />
    </div>
  )
}

function dayLabel(date: string): string {
  const days = Math.round((parseLocalDate(todayISO()).getTime() - parseLocalDate(date).getTime()) / 86400000)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 7 ? `${days} days ago` : formatDate(date)
}
