import { Link, useNavigate } from 'react-router-dom'
import { CalendarCheck, ChevronRight, ClipboardCheck, Lightbulb, MessageCircle, Plus, Target, Trophy, Users } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Spinner } from '../../components/ui'
import { HomeCarousel, Ring, Slide } from '../../components/HomeCarousel'
import { nudgeMessage, whatsappLink } from '../../lib/reminders'
import { weekRangeLabel } from '../../lib/weeklySummary'
import { useTrainerOverview, type AttentionItem, type TrainerOverview } from './trainerOverview'

const REASON_STYLE: Record<AttentionItem['reason'], string> = {
  missed_workout: 'bg-[#fde3e6] text-[#f3263a]',
  no_activity: 'bg-[#dff2fc] text-[#1787c4]',
  checkin_flag: 'bg-[#fde3e6] text-[#f3263a]',
  new_photo: 'bg-[#d6f0e3] text-[#075a38]',
}

export function AttentionRow({ item }: { item: AttentionItem }) {
  const { profile } = useAuth()
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[#e3eff6] pr-2 transition hover:bg-[#eef7fc]">
      <Link to={`/trainer/clients/${item.clientId}`} className="flex min-w-0 flex-1 items-center gap-3 p-3">
        <div className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold ${REASON_STYLE[item.reason]}`}>
          {item.reason === 'checkin_flag' ? <ClipboardCheck className="size-4" /> : item.reason === 'new_photo' ? '📷' : '!'}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[#1e293b]">{item.clientName}</p>
          <p className="truncate text-xs text-[#64748b]">{item.details}</p>
        </div>
        <ChevronRight className="size-4 shrink-0 text-[#94a3b8]" />
      </Link>
      {item.reason !== 'new_photo' && (
        <a
          href={whatsappLink(item.phone, nudgeMessage(item.reason, item.clientName, profile?.full_name || ''))}
          target="_blank"
          rel="noreferrer"
          aria-label={`Message ${item.clientName} on WhatsApp`}
          title="Nudge on WhatsApp"
          className="grid size-9 shrink-0 place-items-center rounded-xl border border-[#d9e9f2] bg-white text-[#1787c4] hover:bg-[#e0f2fb]"
        >
          <MessageCircle className="size-4" />
        </a>
      )}
    </div>
  )
}

function TodaySlide({ o }: { o: TrainerOverview }) {
  const navigate = useNavigate()
  const { total, completed } = o.todayStats
  const pending = o.pendingGoalReviews.length
  const dateLabel = new Date().toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' })

  return (
    <Slide className="relative overflow-hidden bg-gradient-to-br from-[#0f2a3a] via-[#0b4a43] to-[#075a38] text-white">
      <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-[#28a9e8]/30 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-20 -left-10 size-56 rounded-full bg-[#f3263a]/20 blur-2xl" />
      <div className="relative flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#68d6e8]">Today · {dateLabel}</p>
        <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold">
          <Users className="size-3.5 text-[#68d6e8]" />
          {o.activeClientsCount} {o.activeClientsCount === 1 ? 'client' : 'clients'}
        </span>
      </div>

      <div className="relative flex flex-1 flex-col items-center justify-center py-6 text-center">
        {o.activeClientsCount === 0 ? (
          <>
            <div className="grid size-16 place-items-center rounded-2xl bg-white/10"><Target className="size-8 text-[#68d6e8]" /></div>
            <h2 className="mt-5 font-display text-3xl font-bold">Get started</h2>
            <p className="mt-2 max-w-xs text-sm text-white/75">Invite a client, review their goal, then create a plan for them.</p>
          </>
        ) : total === 0 ? (
          <>
            <div className="grid size-16 place-items-center rounded-2xl bg-white/10"><CalendarCheck className="size-8 text-[#68d6e8]" /></div>
            <h2 className="mt-5 font-display text-3xl font-bold">No sessions today</h2>
            <p className="mt-2 text-sm text-white/75">{o.weeklyAdherence.percent}% of workouts done in the last 7 days.</p>
          </>
        ) : (
          <>
            <p className="font-display text-6xl font-bold">
              {completed}<span className="text-3xl text-white/50"> / {total}</span>
            </p>
            <p className="mt-2 text-sm text-white/80">sessions completed today</p>
            <div className="mt-5 flex gap-2 text-xs font-semibold">
              <span className="rounded-full bg-white/10 px-3 py-1.5">{Math.round((completed / total) * 100)}% today</span>
              <span className="rounded-full bg-white/10 px-3 py-1.5">{o.weeklyAdherence.percent}% last 7 days</span>
            </div>
          </>
        )}
      </div>

      <div className="relative space-y-3">
        {pending > 0 && (
          <button onClick={() => navigate('/trainer/insights')} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/25 py-3 text-sm font-semibold hover:bg-white/10">
            <Target className="size-4" />Review {pending} new {pending === 1 ? 'goal' : 'goals'}
          </button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => navigate('/trainer/clients')} className="flex items-center justify-center gap-2 rounded-2xl bg-[#f3263a] py-3.5 text-sm font-semibold shadow-lg shadow-[#f3263a]/30 hover:bg-[#d91f31]">
            <Users className="size-4" />{o.activeClientsCount === 0 ? 'Invite a client' : 'View clients'}
          </button>
          <button onClick={() => navigate('/trainer/plans/new')} className="flex items-center justify-center gap-2 rounded-2xl bg-white/10 py-3.5 text-sm font-semibold hover:bg-white/20">
            <Plus className="size-4" />New plan
          </button>
        </div>
      </div>
    </Slide>
  )
}

function ClientsSlide({ o }: { o: TrainerOverview }) {
  const navigate = useNavigate()
  const chips = [
    { label: 'Falling behind', n: o.statusCounts.behind, cls: 'bg-[#fde3e6] text-[#f3263a]' },
    { label: 'On track', n: o.statusCounts.on_track, cls: 'bg-[#e0f2fb] text-[#1787c4]' },
    { label: 'Improving', n: o.statusCounts.improving, cls: 'bg-[#d6f0e3] text-[#075a38]' },
  ]
  return (
    <Slide className="border border-[#d9e9f2] bg-white">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#1787c4]">Your clients</p>
        <Lightbulb className="size-5 text-[#28a9e8]" />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {chips.map((c) => (
          <button key={c.label} onClick={() => navigate('/trainer/insights')} className={`rounded-2xl px-2 py-3 text-center ${c.cls}`}>
            <p className="font-display text-2xl font-bold">{c.n}</p>
            <p className="mt-0.5 text-[11px] font-semibold">{c.label}</p>
          </button>
        ))}
      </div>
      <h2 className="mt-6 font-display text-lg font-semibold text-[#0f2a3a]">Needs attention</h2>
      <div className="mt-3 flex-1 space-y-2">
        {o.attentionItems.length ? (
          o.attentionItems.slice(0, 3).map((item) => <AttentionRow key={item.clientId} item={item} />)
        ) : (
          <div className="grid h-full min-h-[120px] place-items-center rounded-xl bg-[#eef7fc] p-6 text-sm text-[#64748b]">
            {o.activeClientsCount ? 'All clients are on track ✓' : 'Invite a client to see who needs you.'}
          </div>
        )}
        {o.attentionItems.length > 3 && <p className="text-center text-xs text-[#64748b]">+{o.attentionItems.length - 3} more</p>}
      </div>
      <button onClick={() => navigate('/trainer/insights')} className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f3263a] py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#f3263a]/20 hover:bg-[#d91f31]">
        See all insights<ChevronRight className="size-4" />
      </button>
    </Slide>
  )
}

function WeekSlide({ o }: { o: TrainerOverview }) {
  const navigate = useNavigate()
  const w = o.week
  const pct = w && w.due ? Math.round((w.done / w.due) * 100) : null
  return (
    <Slide className="relative overflow-hidden bg-gradient-to-br from-[#28a9e8] via-[#1787c4] to-[#0f2a3a] text-white">
      <div className="pointer-events-none absolute -right-10 top-10 size-48 rounded-full bg-[#68d6e8]/40 blur-2xl" />
      <div className="relative flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-[.14em] text-white/80">{w?.isLast ? 'Last week' : 'This week'}</p>
        {w && <p className="text-xs font-semibold text-white/80">{weekRangeLabel(w.start)}</p>}
      </div>
      <div className="relative flex flex-1 flex-col items-center justify-center py-4">
        <div className="relative grid place-items-center">
          <Ring pct={pct} size={150} />
          <div className="absolute text-center">
            <p className="font-display text-4xl font-bold">{pct !== null ? `${pct}%` : '—'}</p>
            <p className="text-xs text-white/80">of due workouts done</p>
          </div>
        </div>
        <div className="mt-6 grid w-full grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-white/10 px-2 py-3">
            <p className="font-display text-xl font-bold">{w ? `${w.done}/${w.isLast ? w.due : w.scheduled}` : '—'}</p>
            <p className="text-[11px] text-white/80">workouts</p>
          </div>
          <div className="rounded-2xl bg-white/10 px-2 py-3">
            <p className="flex items-center justify-center gap-1 font-display text-xl font-bold"><Trophy className="size-4" />{w?.pbs ?? 0}</p>
            <p className="text-[11px] text-white/80">personal bests</p>
          </div>
          <div className="rounded-2xl bg-white/10 px-2 py-3">
            <p className="font-display text-xl font-bold">{w && w.checkedIn !== null ? `${w.checkedIn}/${o.activeClientsCount}` : '—'}</p>
            <p className="text-[11px] text-white/80">checked in</p>
          </div>
        </div>
      </div>
      <button onClick={() => navigate('/trainer/insights')} className="relative flex w-full items-center justify-center gap-2 rounded-2xl bg-white py-3.5 text-sm font-semibold text-[#0f2a3a] hover:bg-[#eef7fc]">
        View weekly overview<ChevronRight className="size-4" />
      </button>
    </Slide>
  )
}

export function TrainerDashboard() {
  const o = useTrainerOverview()

  if (o.loading) return <div className="flex justify-center py-24"><Spinner size={40} /></div>
  if (o.error) {
    return (
      <div className="flex flex-col items-center py-20 text-center">
        <p className="mb-4 rounded-lg bg-[#fde3e6] px-4 py-3 text-sm text-[#f3263a]">{o.error}</p>
        <button onClick={o.reload} className="btn-primary">Retry</button>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <HomeCarousel
        label="Home"
        slides={[
          { label: 'Today', node: <TodaySlide o={o} /> },
          { label: 'Clients', node: <ClientsSlide o={o} /> },
          { label: 'This week', node: <WeekSlide o={o} /> },
        ]}
      />
    </div>
  )
}
