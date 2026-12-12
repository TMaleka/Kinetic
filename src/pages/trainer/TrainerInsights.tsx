import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { CheckCircle, MessageCircle, Trophy, TrendingUp } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Spinner } from '../../components/ui'
import { formatDate } from '../../lib/queries'
import { intakeFromGoalRow } from '../../lib/intake'
import { nudgeMessage, whatsappLink } from '../../lib/reminders'
import { CHECKIN_QUESTIONS } from '../../lib/checkins'
import { formatSet } from '../../lib/progress'
import { clientPath } from '../../lib/clientStatus'
import { PROGRAMME_STATUS_LABEL, PROGRAMME_STATUS_STYLE, type ProgrammeStatus } from '../../lib/programme'
import { ProgrammeStatusBadge } from '../../components/GoalProgramme'
import { lastWeekStart, thisWeekStart } from '../../lib/weeklySummary'
import { CoachingInsights } from '../../components/CoachingInsights'
import { TrainerWeeklyOverview } from '../../components/WeeklySummary'
import { AttentionRow, ExpandableList, FeedRow, SectionCard } from '../../components/TrainerUI'
import { TrainerGoalReview } from '../onboarding/TrainerGoalReview'
import { useTrainerOverview, type TrainerOverview } from './trainerOverview'

const STATUS_ORDER: ProgrammeStatus[] = ['behind', 'at_risk', 'on_track', 'ahead']

function GoalProgress({ o }: { o: TrainerOverview }) {
  if (!o.goals.total) return null
  const rows = o.clients
    .filter((c) => c.programme)
    .sort((a, b) => STATUS_ORDER.indexOf(a.programme!.status) - STATUS_ORDER.indexOf(b.programme!.status))
  return (
    <SectionCard id="goal-progress" title="Goal progress" subtitle={`${o.goals.total} client${o.goals.total === 1 ? '' : 's'} on a goal programme`}>
      <div className="grid grid-cols-4 gap-2 text-center">
        {(['on_track', 'at_risk', 'behind', 'ahead'] as ProgrammeStatus[]).map((s) => (
          <div key={s} className={`rounded-xl py-2 ${PROGRAMME_STATUS_STYLE[s]}`}>
            <p className="font-display text-lg font-semibold">{o.goals[s]}</p>
            <p className="text-[10px] font-semibold">{s === 'ahead' ? 'Ahead' : PROGRAMME_STATUS_LABEL[s]}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 space-y-2">
        {rows.map((c) => {
          const p = c.programme!
          return (
            <Link key={c.id} to={clientPath(c.id, 'overview')} className="block rounded-xl border border-[#e3eff6] p-3 transition hover:bg-[#eef7fc]">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold text-[#1e293b]">{c.name}</p>
                <ProgrammeStatusBadge p={p} />
              </div>
              <p className="truncate text-xs text-[#475569]">{c.goal?.label || p.plan.title} · {p.started ? `week ${p.week} of ${p.weeks}` : 'not started'} · {p.completionPct}% of programme done</p>
              <p className="line-clamp-2 text-xs text-[#64748b]">{p.overridden ? p.overrideReason || PROGRAMME_STATUS_LABEL[p.status] : p.reasons[0]}</p>
            </Link>
          )
        })}
      </div>
    </SectionCard>
  )
}

function CheckinTrends({ o }: { o: TrainerOverview }) {
  const { profile } = useAuth()
  if (!o.checkins || o.counts.active === 0) return null
  const avg = (week: string, key: (typeof CHECKIN_QUESTIONS)[number]['key']) => {
    const rows = o.checkins!.filter((c) => c.week_start === week)
    return rows.length ? rows.reduce((n, c) => n + c[key], 0) / rows.length : null
  }
  const thisWeek = thisWeekStart()
  const lastWeek = lastWeekStart()
  const done = o.week.checkedIn ?? 0
  return (
    <SectionCard title="Weekly check-in trends" subtitle={`${done} of ${o.counts.active} clients checked in this week · average scores`}>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8]">
            <th className="pb-1 font-semibold">Area</th>
            <th className="pb-1 text-center font-semibold">Last week</th>
            <th className="pb-1 text-center font-semibold">This week</th>
            <th className="pb-1 text-right font-semibold">Change</th>
          </tr>
        </thead>
        <tbody>
          {CHECKIN_QUESTIONS.map((q) => {
            const prev = avg(lastWeek, q.key)
            const cur = avg(thisWeek, q.key)
            const diff = prev !== null && cur !== null ? cur - prev : null
            const better = diff === null ? 0 : q.highIsBad ? -diff : diff
            return (
              <tr key={q.key} className="border-t border-[#eef4f8]">
                <td className="py-1.5 font-semibold text-[#0f2a3a]">{q.key === 'training' ? 'Training' : q.label}</td>
                <td className="py-1.5 text-center text-[#64748b]">{prev !== null ? prev.toFixed(1) : '—'}</td>
                <td className="py-1.5 text-center font-semibold text-[#0f2a3a]">{cur !== null ? cur.toFixed(1) : '—'}</td>
                <td className={`py-1.5 text-right text-xs font-semibold ${diff === null || Math.abs(diff) < 0.05 ? 'text-[#94a3b8]' : better < 0 ? 'text-[#f3263a]' : 'text-[#075a38]'}`}>
                  {diff === null ? '—' : Math.abs(diff) < 0.05 ? 'Same' : `${diff > 0 ? '↑' : '↓'} ${Math.abs(diff).toFixed(1)}`}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {o.checkinMissing.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold text-[#64748b]">Not checked in yet</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {o.checkinMissing.slice(0, 8).map((c) => (
              <a
                key={c.id}
                href={whatsappLink(c.phone, nudgeMessage('checkin_due', c.name, profile?.full_name || ''))}
                target="_blank"
                rel="noreferrer"
                title="Remind on WhatsApp"
                className="flex items-center gap-1.5 rounded-full border border-[#d9e9f2] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#eef7fc]"
              >
                <MessageCircle className="size-3.5 text-[#1787c4]" />{c.name}
              </a>
            ))}
            {o.checkinMissing.length > 8 && <span className="px-2 py-1.5 text-xs text-[#64748b]">+{o.checkinMissing.length - 8} more</span>}
          </div>
        </div>
      )}
    </SectionCard>
  )
}

export function TrainerInsights() {
  const { profile } = useAuth()
  const { hash } = useLocation()
  const o = useTrainerOverview()

  useEffect(() => {
    if (!o.loading && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [o.loading, hash])

  if (o.loading) return <div className="flex justify-center py-24"><Spinner size={40} /></div>

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#0f2a3a]">Insights</h1>
        <p className="mt-1 text-sm text-[#64748b]">The detail behind your Home numbers.</p>
      </div>
      {o.error && <p className="rounded-lg bg-[#fde3e6] px-4 py-3 text-sm text-[#f3263a]">{o.error}</p>}

      {profile && <TrainerWeeklyOverview trainerId={profile.id} />}

      <GoalProgress o={o} />

      {o.attention.length > 0 && (
        <SectionCard title="Clients needing attention" subtitle="Most urgent first">
          <div className="space-y-2">{o.attention.map((item) => <AttentionRow key={item.key} item={item} />)}</div>
        </SectionCard>
      )}

      {o.pendingGoalReviews.length > 0 && (
        <SectionCard
          id="goal-reviews"
          title="Goals to approve"
          subtitle="Clients waiting for goal confirmation"
          action={<span className="flex items-center gap-1.5 text-xs font-semibold text-[#1787c4]"><CheckCircle className="size-4" />{o.pendingGoalReviews.length} pending</span>}
        >
          <div className="space-y-4">
            {o.pendingGoalReviews.map((goalRequest) => (
              <TrainerGoalReview
                key={goalRequest.id}
                goalRequest={{
                  clientId: goalRequest.client_id,
                  clientName: goalRequest.client?.full_name || 'Client',
                  goal: goalRequest.goal,
                  startingWeight: goalRequest.starting_weight ?? '—',
                  targetWeight: goalRequest.target_weight ?? '—',
                  timeline: goalRequest.timeline || 'Not specified',
                  submittedAt: goalRequest.created_at,
                  details: intakeFromGoalRow(goalRequest),
                }}
                onConfirm={(feedback) => o.reviewGoal(goalRequest, 'confirm', undefined, feedback)}
                onAdjust={(adjustedGoal, feedback) => o.reviewGoal(goalRequest, 'adjust', adjustedGoal, feedback)}
                onReject={() => o.reviewGoal(goalRequest, 'reject')}
              />
            ))}
          </div>
        </SectionCard>
      )}

      {o.counts.active > 0 && (
        <SectionCard title="Strength progression" subtitle="Biggest gains in the last 4 weeks">
          {o.gains.length ? (
            <div className="space-y-2">
              <ExpandableList items={o.gains} initial={4} render={(g) => (
                <Link key={`${g.clientId}:${g.exercise}`} to={clientPath(g.clientId, 'progress')} className="flex items-center gap-3 rounded-xl border border-[#e3eff6] p-3 hover:bg-[#eef7fc]">
                  <div className="grid size-9 shrink-0 place-items-center rounded-full bg-[#d6f0e3] text-[#075a38]"><TrendingUp className="size-4" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#1e293b]">{g.clientName} · {g.exercise}</p>
                    <p className="truncate text-xs text-[#64748b]">{g.from} → {g.to}</p>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-[#075a38]">{g.gain}</span>
                </Link>
              )} />
            </div>
          ) : (
            <p className="text-sm text-[#64748b]">No strength gains logged in the last 4 weeks yet.</p>
          )}
        </SectionCard>
      )}

      {o.counts.active > 0 && (
        <SectionCard title="Personal bests" subtitle={`${o.records.length} in the last 4 weeks`}>
          {o.records.length ? (
            <div className="space-y-2">
              <ExpandableList items={o.records} initial={4} render={(r) => (
                <Link key={`${r.clientId}:${r.name}:${r.date}`} to={clientPath(r.clientId, 'progress')} className="flex items-center gap-3 rounded-xl border border-[#e3eff6] p-3 hover:bg-[#eef7fc]">
                  <div className="grid size-9 shrink-0 place-items-center rounded-full bg-[#fff1d6] text-[#b45309]"><Trophy className="size-4" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#1e293b]">{r.clientName} · {r.name}</p>
                    <p className="truncate text-xs text-[#64748b]">{formatSet(r.set)} · was {formatSet(r.previous)}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-[#94a3b8]">{formatDate(r.date)}</span>
                </Link>
              )} />
            </div>
          ) : (
            <p className="text-sm text-[#64748b]">No personal bests in the last 4 weeks yet.</p>
          )}
        </SectionCard>
      )}

      <CheckinTrends o={o} />

      <CoachingInsights clients={o.clients} />

      {o.feed.length > 0 && (
        <SectionCard title="Recent activity" subtitle="Last 2 weeks">
          <div className="-mx-2 divide-y divide-[#f1f5f9]"><ExpandableList items={o.feed} initial={6} render={(item) => <FeedRow key={item.key} item={item} />} /></div>
        </SectionCard>
      )}
    </div>
  )
}
