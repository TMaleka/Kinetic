import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Calendar, Check, ChevronLeft, ChevronRight, ClipboardCheck, Download, Dumbbell, Flame, Play, Share2, Target, TrendingUp, Trophy } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { Modal, Spinner } from '../../components/ui'
import { todayISO, computeStreak, formatDate } from '../../lib/queries'
import { fetchCheckins, weekStartISO, type WeeklyCheckin } from '../../lib/checkins'
import { ensureClientReminders } from '../../lib/reminders'
import { sendClientWeeklyRecap } from '../../components/WeeklySummary'
import { exerciseHistory, fetchSessionsWithLogs, formatKg, setBeats, topSet, type SessionWithLogs } from '../../lib/progress'
import { fetchGoalProgress, headlineMetric } from '../../lib/goalProgress'
import { intakeFromGoalRow, goalLabel, type IntakeDetails } from '../../lib/intake'
import type { MetricDef } from '../../lib/goalMetrics'
import { downloadImage, renderShareCard, shareImage, type ShareCardData } from '../../lib/shareCard'

type Headline = { def: MetricDef; latest?: number; pct: number | null; count: number } | null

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
  goal: any
  details: Partial<IntakeDetails> | null
  headline: Headline
}

function sessionStats(s: SessionWithLogs, all: SessionWithLogs[]) {
  let sets = 0
  let volume = 0
  const byExercise = new Map<string, SessionWithLogs['session_logs']>()
  for (const log of s.session_logs || []) {
    if (log.completed && (log.reps ?? 0) > 0) {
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

function Ring({ pct, size = 168 }: { pct: number | null; size?: number }) {
  const r = size / 2 - 12
  const c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e0f3fc" strokeWidth="14" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="url(#ring)"
        strokeWidth="14"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c - (c * (pct ?? 0)) / 100}
        className="transition-[stroke-dashoffset] duration-700"
      />
      <defs>
        <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#28a9e8" />
          <stop offset="100%" stopColor="#075a38" />
        </linearGradient>
      </defs>
    </svg>
  )
}

function Slide({ children, className }: { children: ReactNode; className: string }) {
  return (
    <div className="w-full shrink-0 snap-center px-1" role="group" aria-roledescription="slide">
      <div className={`flex h-full min-h-[480px] flex-col rounded-[28px] p-6 sm:p-8 ${className}`}>{children}</div>
    </div>
  )
}

function TodaySlide({ d, onShare }: { d: HomeData; onShare: () => void }) {
  const navigate = useNavigate()
  const s = d.today
  const done = s?.status === 'completed'
  const started = !!s?.session_logs?.some((l) => l.completed)
  const dateLabel = new Date().toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' })

  return (
    <Slide className="relative overflow-hidden bg-gradient-to-br from-[#0f2a3a] via-[#0b4a43] to-[#075a38] text-white">
      <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-[#28a9e8]/30 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-20 -left-10 size-56 rounded-full bg-[#f3263a]/20 blur-2xl" />
      <div className="relative flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#68d6e8]">Today · {dateLabel}</p>
        <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold" aria-label="Current streak">
          <Flame className="size-4 text-[#ff8a3d]" />
          {d.streak}-day streak
        </span>
      </div>

      <div className="relative flex flex-1 flex-col items-center justify-center py-6 text-center">
        {s && done ? (
          <>
            <div className="grid size-28 place-items-center rounded-full bg-[#68d6e8]/20 animate-pop">
              <div className="grid size-20 place-items-center rounded-full bg-[#68d6e8] text-[#0f2a3a]">
                <Check className="size-11" strokeWidth={3} />
              </div>
            </div>
            <p className="mt-5 font-display text-3xl font-bold tracking-tight">Workout complete</p>
            <p className="mt-1 text-sm text-white/75">{s.title}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs font-semibold">
              <span className="rounded-full bg-white/10 px-3 py-1.5">{d.sets} sets</span>
              {d.volume > 0 && <span className="rounded-full bg-white/10 px-3 py-1.5">{formatKg(d.volume)} kg lifted</span>}
              {d.prs > 0 && <span className="flex items-center gap-1 rounded-full bg-[#f3263a] px-3 py-1.5"><Trophy className="size-3.5" />{d.prs} new PB{d.prs === 1 ? '' : 's'}</span>}
            </div>
          </>
        ) : s ? (
          <>
            <div className="grid size-20 place-items-center rounded-3xl bg-white/10">
              <Dumbbell className="size-9 text-[#68d6e8]" />
            </div>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[.14em] text-white/60">Planned workout</p>
            <p className="mt-1 font-display text-3xl font-bold tracking-tight">{s.title}</p>
            {d.exerciseCount > 0 && <p className="mt-2 text-sm text-white/75">{d.exerciseCount} exercise{d.exerciseCount === 1 ? '' : 's'}</p>}
            <p className="mt-4 text-sm text-white/75">{d.streak > 0 ? `Keep your ${d.streak}-day streak going.` : 'Start a streak today.'}</p>
          </>
        ) : (
          <>
            <div className="grid size-20 place-items-center rounded-3xl bg-white/10">
              <Calendar className="size-9 text-[#68d6e8]" />
            </div>
            <p className="mt-5 font-display text-3xl font-bold tracking-tight">Rest day</p>
            <p className="mt-2 max-w-xs text-sm text-white/75">
              {d.next
                ? `Next up: ${d.next.title}, ${formatDate(d.next.scheduled_date)}.`
                : d.hasTrainer
                  ? "Your workouts appear here once your trainer assigns a plan."
                  : 'Connect with a trainer to get your workouts.'}
            </p>
          </>
        )}
      </div>

      <div className="relative space-y-3">
        {s && done ? (
          <div className="grid grid-cols-2 gap-3">
            <button onClick={onShare} className="flex items-center justify-center gap-2 rounded-2xl bg-[#f3263a] py-4 text-sm font-bold text-white hover:bg-[#d01a2d]">
              <Share2 className="size-4" />Share
            </button>
            <button onClick={() => navigate(`/app/workouts/${s.id}`)} className="rounded-2xl bg-white/10 py-4 text-sm font-semibold text-white hover:bg-white/20">
              View workout
            </button>
          </div>
        ) : s ? (
          <button onClick={() => navigate(`/app/workouts/${s.id}`)} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f3263a] py-4 text-base font-bold text-white shadow-lg shadow-[#f3263a]/30 hover:bg-[#d01a2d]">
            <Play className="size-5" fill="currentColor" />{started ? 'Continue' : 'Start now'}
          </button>
        ) : d.hasTrainer ? (
          <button onClick={() => navigate('/app/workouts')} className="w-full rounded-2xl bg-white/10 py-4 text-sm font-semibold text-white hover:bg-white/20">
            See my schedule
          </button>
        ) : (
          <button onClick={() => navigate('/app/profile')} className="w-full rounded-2xl bg-[#f3263a] py-4 text-sm font-bold text-white hover:bg-[#d01a2d]">
            View invitations
          </button>
        )}
        {d.checkin === null && d.hasTrainer && (
          <button onClick={() => navigate('/app/checkin')} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/20 py-3 text-xs font-semibold text-white/90 hover:bg-white/10">
            <ClipboardCheck className="size-4" />Weekly check-in is due
          </button>
        )}
      </div>
    </Slide>
  )
}

function ProgressSlide({ d }: { d: HomeData }) {
  const navigate = useNavigate()
  const h = d.headline
  const unit = h?.def.unit || ''
  const fmt = (v: number) => `${formatKg(v)}${unit.startsWith('/') ? unit : ` ${unit}`}`
  const toGo = h && h.latest !== undefined && h.def.target !== undefined ? Math.abs(h.def.target - h.latest) : null
  const reached =
    !!h && h.latest !== undefined && h.def.target !== undefined && (h.def.lowerIsBetter ? h.latest <= h.def.target : h.latest >= h.def.target)

  return (
    <Slide className="border border-[#d9e9f2] bg-white">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#1787c4]">Progress</p>
        <TrendingUp className="size-5 text-[#28a9e8]" />
      </div>
      <p className="mt-2 font-display text-2xl font-semibold text-[#0f2a3a]">{h ? h.def.label : 'Your progress'}</p>

      <div className="flex flex-1 flex-col items-center justify-center py-4">
        <div className="relative">
          <Ring pct={h?.pct ?? 0} />
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <p className="font-display text-4xl font-bold text-[#0f2a3a]">{h?.pct !== null && h?.pct !== undefined ? `${h.pct}%` : '—'}</p>
              <p className="text-[11px] font-semibold uppercase tracking-[.1em] text-[#64748b]">of the way</p>
            </div>
          </div>
        </div>
        <p className="mt-5 text-center font-display text-xl font-semibold text-[#0f2a3a]">
          {!h || h.count === 0
            ? 'No readings yet'
            : reached
              ? 'Target reached!'
              : toGo !== null
                ? `${fmt(toGo)} to go`
                : `Now ${fmt(h.latest!)}`}
        </p>
        <div className="mt-3 flex gap-2 text-xs">
          {h?.def.baseline !== undefined && <span className="rounded-full bg-[#eef7fc] px-3 py-1 text-[#475569]">Start {fmt(h.def.baseline)}</span>}
          {h?.latest !== undefined && <span className="rounded-full bg-[#e0f3fc] px-3 py-1 font-semibold text-[#1787c4]">Now {fmt(h.latest)}</span>}
          {h?.def.target !== undefined && <span className="rounded-full bg-[#d6f0e3] px-3 py-1 font-semibold text-[#075a38]">Target {fmt(h.def.target)}</span>}
        </div>
        {h && h.count === 0 && <p className="mt-3 max-w-xs text-center text-xs text-[#64748b]">Log your first reading to see how far you are from your goal.</p>}
        {h && h.count > 0 && h.def.target === undefined && <p className="mt-3 max-w-xs text-center text-xs text-[#64748b]">Add a target to your goal to see how far you have to go.</p>}
      </div>

      <div className="space-y-2">
        <button onClick={() => navigate(h ? `/app/progress?log=${encodeURIComponent(h.def.key)}` : '/app/progress')} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f3263a] py-4 text-base font-bold text-white hover:bg-[#d01a2d]">
          Log progress
        </button>
        <button onClick={() => navigate('/app/progress')} className="w-full py-2 text-xs font-semibold text-[#1787c4]">See all progress</button>
      </div>
    </Slide>
  )
}

function GoalSlide({ d }: { d: HomeData }) {
  const navigate = useNavigate()
  const goal = d.goal
  const deadline = d.details?.targetDate || goal?.target_date
  const daysLeft = deadline ? Math.ceil((new Date(deadline).getTime() - Date.now()) / 86400000) : null
  const why = d.details?.motivation?.trim() || d.details?.successMeasure?.trim()

  return (
    <Slide className="relative overflow-hidden bg-gradient-to-br from-[#28a9e8] via-[#1787c4] to-[#0f2a3a] text-white">
      <div className="pointer-events-none absolute -right-10 top-10 size-48 rounded-full bg-[#68d6e8]/40 blur-2xl" />
      <div className="relative flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-[.14em] text-white/80">My goal</p>
        <Target className="size-5 text-white/80" />
      </div>
      {goal ? (
        <>
          <div className="relative flex flex-1 flex-col justify-center py-6">
            {d.details?.primaryGoal && <p className="text-sm font-semibold text-[#d4f4f9]">{goalLabel(d.details.primaryGoal)}</p>}
            <p className="mt-1 font-display text-3xl font-bold leading-tight tracking-tight">{goal.goal}</p>
            {daysLeft !== null && (
              <div className="mt-6 flex items-baseline gap-2">
                <span className="font-display text-6xl font-bold">{Math.abs(daysLeft)}</span>
                <span className="text-sm font-semibold text-white/80">{daysLeft >= 0 ? (daysLeft === 1 ? 'day to go' : 'days to go') : 'days past your deadline'}</span>
              </div>
            )}
            {d.headline?.pct !== null && d.headline?.pct !== undefined && (
              <div className="mt-5">
                <div className="h-2 rounded-full bg-white/20"><div className="h-2 rounded-full bg-white" style={{ width: `${d.headline.pct}%` }} /></div>
                <p className="mt-1.5 text-xs font-semibold text-white/85">{d.headline.pct}% of the way there</p>
              </div>
            )}
            {why && (
              <blockquote className="mt-6 rounded-2xl bg-white/10 p-4 text-sm italic leading-relaxed">
                <span className="mb-1 block text-[10px] font-semibold uppercase not-italic tracking-[.14em] text-white/70">Your why</span>
                “{why}”
              </blockquote>
            )}
          </div>
          <button onClick={() => navigate('/app/goals')} className="relative w-full rounded-2xl bg-white py-4 text-base font-bold text-[#0f2a3a] hover:bg-[#eef7fc]">
            View full goal
          </button>
        </>
      ) : (
        <>
          <div className="relative flex flex-1 flex-col justify-center py-6">
            <p className="font-display text-3xl font-bold leading-tight">What are you working towards?</p>
            <p className="mt-3 text-sm text-white/80">Set one main goal with a target and a deadline. Your trainer will plan around it.</p>
          </div>
          <button onClick={() => navigate('/app/goals/edit')} className="relative w-full rounded-2xl bg-white py-4 text-base font-bold text-[#0f2a3a] hover:bg-[#eef7fc]">
            Set my goal
          </button>
        </>
      )}
    </Slide>
  )
}

const SLIDES = ['Today', 'Progress', 'Goal']

export function ClientDashboard() {
  const { profile } = useAuth()
  const [data, setData] = useState<HomeData | null>(null)
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const track = useRef<HTMLDivElement>(null)
  const [share, setShare] = useState<{ blob: Blob; url: string } | null>(null)
  const [sharing, setSharing] = useState(false)
  const [shareMsg, setShareMsg] = useState('')

  useEffect(() => {
    if (profile) load()
  }, [profile])

  useEffect(() => () => { if (share) URL.revokeObjectURL(share.url) }, [share])

  const load = async () => {
    if (!profile) return
    setError('')
    try {
      const today = todayISO()
      const [rows, { data: links }, goalProgress] = await Promise.all([
        fetchSessionsWithLogs([profile.id]),
        supabase.from('trainer_client_links').select('trainer_id').eq('client_id', profile.id).eq('status', 'active'),
        fetchGoalProgress(profile.id).catch((err) => {
          console.error('Failed to load goal progress:', err)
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
      let checkin: WeeklyCheckin | null | undefined
      try {
        const res = await fetchCheckins([profile.id], 1)
        checkin = res === null ? undefined : res.find((r) => r.week_start === weekStart) ?? null
      } catch (err) {
        console.error(err)
      }
      ensureClientReminders(profile.id, checkin === undefined ? null : weekStart, checkin === undefined ? null : !!checkin).catch((err) =>
        console.error('Reminders failed:', err),
      )

      const goal = goalProgress?.active || null
      setData({
        today: todaySession,
        exerciseCount,
        next,
        streak,
        ...stats,
        hasTrainer: !!links?.length,
        checkin,
        goal,
        details: goal ? intakeFromGoalRow(goal) : null,
        headline: goalProgress ? headlineMetric(goalProgress.defs, goalProgress.points) : null,
      })
    } catch (err) {
      console.error(err)
      setError('Failed to load your home screen. Please try again.')
    }
  }

  const onScroll = () => {
    const el = track.current
    if (!el) return
    setIndex(Math.max(0, Math.min(SLIDES.length - 1, Math.round(el.scrollLeft / el.clientWidth))))
  }

  const goTo = (i: number) => {
    const el = track.current
    if (!el) return
    el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' })
  }

  const openShare = async () => {
    if (!data?.today) return
    setSharing(true)
    setShareMsg('')
    try {
      const card: ShareCardData = {
        title: data.today.title,
        dateLabel: new Date(data.today.completed_at || Date.now()).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' }),
        sets: data.sets,
        volume: data.volume,
        streak: data.streak,
        prs: data.prs,
      }
      const blob = await renderShareCard(card)
      setShare({ blob, url: URL.createObjectURL(blob) })
    } catch (err) {
      console.error(err)
      setShareMsg('Could not create the image.')
    } finally {
      setSharing(false)
    }
  }

  const filename = `kinetic-workout-${todayISO()}.png`

  if (error) {
    return (
      <div className="flex flex-col items-center py-20 text-center">
        <p className="mb-4 rounded-lg bg-[#fde3e6] px-4 py-3 text-sm text-[#f3263a]">{error}</p>
        <button onClick={load} className="btn-primary">Retry</button>
      </div>
    )
  }

  if (!data) return <div className="flex justify-center py-24"><Spinner size={40} /></div>

  return (
    <div className="mx-auto w-full max-w-md">
      <div className="relative">
        <div
          ref={track}
          onScroll={onScroll}
          className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
          aria-roledescription="carousel"
          aria-label="Home"
        >
          <TodaySlide d={data} onShare={openShare} />
          <ProgressSlide d={data} />
          <GoalSlide d={data} />
        </div>
        {index > 0 && (
          <button onClick={() => goTo(index - 1)} aria-label="Previous screen" className="absolute -left-14 top-1/2 hidden size-10 -translate-y-1/2 place-items-center rounded-full border border-[#d9e9f2] bg-white text-[#0f2a3a] shadow-sm hover:bg-[#eef7fc] md:grid">
            <ChevronLeft className="size-5" />
          </button>
        )}
        {index < SLIDES.length - 1 && (
          <button onClick={() => goTo(index + 1)} aria-label="Next screen" className="absolute -right-14 top-1/2 hidden size-10 -translate-y-1/2 place-items-center rounded-full border border-[#d9e9f2] bg-white text-[#0f2a3a] shadow-sm hover:bg-[#eef7fc] md:grid">
            <ChevronRight className="size-5" />
          </button>
        )}
      </div>

      <div className="mt-5 flex justify-center gap-2">
        {SLIDES.map((label, i) => (
          <button
            key={label}
            onClick={() => goTo(i)}
            aria-label={`Show ${label}`}
            aria-current={i === index}
            className={`h-2.5 rounded-full transition-all ${i === index ? 'w-7 bg-[#f3263a]' : 'w-2.5 bg-[#c9dbe6] hover:bg-[#94a3b8]'}`}
          />
        ))}
      </div>

      {sharing && <div className="fixed inset-0 z-50 grid place-items-center bg-[#0f2a3a]/40"><Spinner size={40} /></div>}
      {shareMsg && <p className="mt-4 text-center text-xs text-[#f3263a]">{shareMsg}</p>}

      <Modal open={!!share} onClose={() => setShare(null)} title="Share your workout" maxWidth="max-w-sm">
        {share && (
          <div className="space-y-4">
            <img src={share.url} alt="Workout complete wallpaper" className="mx-auto max-h-[55vh] rounded-2xl shadow-lg" />
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={async () => {
                  const res = await shareImage(share.blob, filename, 'Workout done with KineTic. Every workout moves you forward.')
                  if (res === 'downloaded') setShareMsg('Image saved. Post it from your photos.')
                  if (res !== 'cancelled') setShare(null)
                }}
                className="btn-primary py-3"
              >
                <Share2 className="size-4" />Share
              </button>
              <button onClick={() => downloadImage(share.blob, filename)} className="btn-secondary py-3">
                <Download className="size-4" />Save image
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
