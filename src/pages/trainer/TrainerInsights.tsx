import { CalendarDays, CheckCircle, MessageCircle, Target, TrendingUp, Activity } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Spinner } from '../../components/ui'
import { formatRelative } from '../../lib/queries'
import { intakeFromGoalRow } from '../../lib/intake'
import { nudgeMessage, whatsappLink } from '../../lib/reminders'
import { CoachingInsights } from '../../components/CoachingInsights'
import { TrainerWeeklyOverview } from '../../components/WeeklySummary'
import { TrainerGoalReview } from '../onboarding/TrainerGoalReview'
import { useTrainerOverview } from './trainerOverview'
import { AttentionRow } from './TrainerDashboard'

export function TrainerInsights() {
  const { profile } = useAuth()
  const o = useTrainerOverview()

  if (o.loading) return <div className="flex justify-center py-24"><Spinner size={40} /></div>

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[.14em] text-[#1787c4]">Coaching</p>
        <h1 className="font-display text-4xl font-semibold tracking-tight text-[#0f2a3a]">Insights</h1>
        <p className="mt-2 text-sm text-[#64748b]">Who's on track, who needs you and who's improving.</p>
      </div>
      {o.error && <p className="rounded-lg bg-[#fde3e6] px-4 py-3 text-sm text-[#f3263a]">{o.error}</p>}

      {o.pendingGoalReviews.length > 0 && (
        <section className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Pending goal reviews</h2>
              <p className="mt-1 text-xs text-[#64748b]">Clients waiting for goal confirmation</p>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle className="size-4 text-[#1787c4]" />
              <span className="text-xs font-semibold text-[#1787c4]">{o.pendingGoalReviews.length} pending</span>
            </div>
          </div>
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
        </section>
      )}
      {o.attentionItems.length > 0 && (
        <section className="card p-6">
          <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Needs attention</h2>
          <p className="mt-1 text-xs text-[#64748b]">Clients who need your help</p>
          <div className="mt-5 space-y-2">
            {o.attentionItems.map((item) => <AttentionRow key={item.clientId} item={item} />)}
          </div>
        </section>
      )}

      {profile && <TrainerWeeklyOverview trainerId={profile.id} />}

      {profile && <CoachingInsights trainerId={profile.id} />}

      {o.checkinSummary && o.activeClientsCount > 0 && (
        <section className="card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Weekly check-ins</h2>
              <p className="mt-1 text-xs text-[#64748b]">{o.checkinSummary.done} of {o.activeClientsCount} clients checked in this week</p>
            </div>
            <div className="h-2 w-40 overflow-hidden rounded-full bg-[#dcecf5]">
              <div className="h-full rounded-full bg-[#28a9e8]" style={{ width: `${Math.round((o.checkinSummary.done / o.activeClientsCount) * 100)}%` }} />
            </div>
          </div>
          {o.checkinSummary.missing.length > 0 && [0, 5, 6].includes(new Date().getDay()) && (
            <div className="mt-5 flex flex-wrap gap-2">
              {o.checkinSummary.missing.slice(0, 8).map((c) => (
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
              {o.checkinSummary.missing.length > 8 && <span className="px-2 py-1.5 text-xs text-[#64748b]">+{o.checkinSummary.missing.length - 8} more</span>}
            </div>
          )}
        </section>
      )}

      {o.recentActivity.length > 0 && (
        <section className="card p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Recent activity</h2>
              <p className="mt-1 text-xs text-[#64748b]">Latest updates from your clients</p>
            </div>
          </div>
          <div className="mt-6 space-y-3">
            {o.recentActivity.map((event) => (
              <div key={event.id} className="flex items-center gap-4 rounded-xl border border-[#e3eff6] p-4">
                <div className={`grid size-10 place-items-center rounded-xl ${
                  event.event_type === 'workout_completed' ? 'bg-[#d6f0e3] text-[#075a38]' :
                  event.event_type === 'measurement_logged' ? 'bg-[#dff2fc] text-[#1787c4]' :
                  event.event_type === 'photo_uploaded' ? 'bg-[#d4f4f9] text-[#0e7490]' :
                  'bg-[#f1f5f9] text-[#64748b]'
                }`}>
                  {event.event_type === 'workout_completed' ? <TrendingUp className="size-4" /> :
                   event.event_type === 'measurement_logged' ? <Target className="size-4" /> :
                   event.event_type === 'photo_uploaded' ? <CalendarDays className="size-4" /> :
                   <Activity className="size-4" />}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-[#1e293b]">{event.title}</p>
                  <p className="text-xs text-[#64748b]">{formatRelative(event.created_at)}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
