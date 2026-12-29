import { Link } from 'react-router-dom'
import { BillingNotice } from '../../components/BillingNotice'
import { ChevronRight, Plus, UserPlus } from 'lucide-react'
import { Spinner } from '../../components/ui'
import { AttentionRow, FeedRow, SectionCard } from '../../components/TrainerUI'
import { weekRangeLabel } from '../../lib/weeklySummary'
import { useTrainerOverview } from './trainerOverview'

function HeroStat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-2xl bg-white/10 px-3 py-3">
      <p className="font-display text-2xl font-bold">{value}</p>
      <p className="mt-0.5 text-[11px] leading-tight text-white/75">{label}</p>
    </div>
  )
}

function WeekStat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl bg-[#f3f8fb] px-3 py-2.5">
      <p className="font-display text-xl font-semibold text-[#0f2a3a]">{value}</p>
      <p className="text-[11px] text-[#64748b]">{label}</p>
    </div>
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

  const dateLabel = new Date().toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' })
  const actions = o.attention.filter((a) => a.tone !== 'celebrate').length
  const summary =
    o.counts.active === 0
      ? 'Invite your first client to start coaching.'
      : [
          o.today.scheduled ? `${o.today.scheduled} workout${o.today.scheduled === 1 ? '' : 's'} scheduled today` : 'No workouts scheduled today',
          actions ? `${actions} thing${actions === 1 ? '' : 's'} need${actions === 1 ? 's' : ''} you` : 'nothing waiting for you',
        ].join(' · ')
  const w = o.week

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <BillingNotice />
      <div>
        <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#1787c4]">{dateLabel}</p>
        <p className="mt-1 text-sm text-[#475569]">{summary}</p>
      </div>

      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1787c4] via-[#0e4f78] to-[#0f2a3a] p-5 text-white shadow-lg shadow-[#1787c4]/20">
        <div className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-[#68d6e8]/20 blur-2xl" />
        <div className="relative flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#68d6e8]">Coaching overview</p>
            <p className="mt-2 font-display text-5xl font-bold">{w.percent !== null ? `${w.percent}%` : '—'}</p>
            <p className="text-xs text-white/75">workout adherence this week{w.due ? ` · ${w.done} of ${w.due} due` : ''}</p>
          </div>
        </div>
        <div className="relative mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <HeroStat value={String(o.counts.active)} label={o.counts.active === 1 ? 'active client' : 'active clients'} />
          <HeroStat value={`${o.today.completed}`} label={`workout${o.today.completed === 1 ? '' : 's'} done today`} />
          <HeroStat value={String(o.counts.onTrack)} label="on track" />
          <HeroStat value={String(o.counts.attention)} label="need attention" />
        </div>
        {o.goals.total > 0 && (
          <Link to="/trainer/insights#goal-progress" className="relative mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-white/10 px-3 py-2.5 text-[11px] text-white/80 hover:bg-white/15">
            <span className="font-semibold uppercase tracking-wider text-[#68d6e8]">Goals</span>
            <span><b className="text-white">{o.goals.on_track}</b> on track</span>
            <span><b className="text-white">{o.goals.at_risk}</b> at risk</span>
            <span><b className="text-white">{o.goals.behind}</b> behind</span>
            <span><b className="text-white">{o.goals.ahead}</b> ahead</span>
            <ChevronRight className="ml-auto size-3.5" />
          </Link>
        )}
      </section>

      <SectionCard
        title="Needs your attention"
        subtitle={o.attention.length ? 'Most urgent first' : undefined}
        action={o.attention.length > 5 ? <Link to="/trainer/insights" className="text-xs font-semibold text-[#1787c4]">See all {o.attention.length}</Link> : undefined}
      >
        {o.attention.length ? (
          <div className="space-y-2">{o.attention.slice(0, 5).map((item) => <AttentionRow key={item.key} item={item} />)}</div>
        ) : (
          <p className="rounded-xl bg-[#eef7fc] p-5 text-center text-sm text-[#64748b]">
            {o.counts.active ? 'All caught up. Every client is on track.' : 'Invite a client to see who needs you.'}
          </p>
        )}
      </SectionCard>

      <SectionCard title="Client activity" subtitle="Last 2 weeks, newest first">
        {o.feed.length ? (
          <div className="-mx-2 divide-y divide-[#f1f5f9]">{o.feed.slice(0, 6).map((item) => <FeedRow key={item.key} item={item} />)}</div>
        ) : (
          <p className="rounded-xl bg-[#eef7fc] p-5 text-center text-sm text-[#64748b]">Completed workouts, check-ins and personal bests appear here.</p>
        )}
      </SectionCard>

      <SectionCard
        title="This week"
        subtitle={weekRangeLabel(w.start)}
        action={<Link to="/trainer/insights" className="flex items-center gap-1 text-xs font-semibold text-[#1787c4]">Insights<ChevronRight className="size-3.5" /></Link>}
      >
        <div className="grid grid-cols-3 gap-2">
          <WeekStat value={String(w.scheduled)} label="scheduled" />
          <WeekStat value={String(w.done)} label="completed" />
          <WeekStat value={String(w.remaining)} label="remaining" />
          <WeekStat value={w.percent !== null ? `${w.percent}%` : '—'} label="adherence" />
          <WeekStat value={w.checkedIn !== null ? `${w.checkedIn}/${o.counts.active}` : '—'} label="check-ins" />
          <WeekStat value={String(w.pbs)} label="personal bests" />
        </div>
        <Link to="/trainer/insights" className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#28a9e8] py-3 text-sm font-semibold text-white hover:bg-[#1787c4]">
          View full insights<ChevronRight className="size-4" />
        </Link>
      </SectionCard>

      <div className="grid grid-cols-2 gap-3">
        <Link to="/trainer/clients?invite=1" className="flex items-center justify-center gap-2 rounded-xl border border-[#d9e9f2] bg-white py-3 text-sm font-semibold text-[#334155] hover:bg-[#eef7fc]">
          <UserPlus className="size-4 text-[#1787c4]" />Invite client
        </Link>
        <Link to="/trainer/plans/new" className="flex items-center justify-center gap-2 rounded-xl border border-[#d9e9f2] bg-white py-3 text-sm font-semibold text-[#334155] hover:bg-[#eef7fc]">
          <Plus className="size-4 text-[#1787c4]" />Create plan
        </Link>
      </div>
    </div>
  )
}
