import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, CalendarDays, Target, Users, TrendingUp, ArrowUpRight, Plus, Activity, CheckCircle, MessageCircle, ClipboardCheck } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { Spinner, Hint } from '../../components/ui'
import { formatRelative, todayISO, addDays, toLocalISO, adherencePercent } from '../../lib/queries'
import { TrainerGoalReview } from '../onboarding/TrainerGoalReview'
import { intakeFromGoalRow } from '../../lib/intake'
import { checkinFlags, fetchCheckins, weekStartISO } from '../../lib/checkins'
import { nudgeMessage, whatsappLink } from '../../lib/reminders'
import { CoachingInsights } from '../../components/CoachingInsights'
import { TrainerWeeklyOverview } from '../../components/WeeklySummary'

type AttentionItem = {
  clientId: string
  clientName: string
  avatarUrl: string | null
  phone?: string | null
  reason: 'missed_workout' | 'no_activity' | 'new_photo' | 'checkin_flag'
  details: string
}

function StatCard({ label, value, detail, icon: Icon, accent = 'lime' }: { label: string; value: string; detail: string; icon: any; accent?: 'lime' | 'lavender' | 'peach' }) {
  const bg = accent === 'lime' ? 'bg-[#d6f0e3]' : accent === 'lavender' ? 'bg-[#d4f4f9]' : 'bg-[#dff2fc]'
  const iconColor = accent === 'lime' ? 'text-[#075a38]' : accent === 'lavender' ? 'text-[#0e7490]' : 'text-[#1787c4]'
  return (
    <div className={`stat-card ${bg}`}>
      <div className="flex items-start justify-between">
        <div className="label">{label}</div>
        <div className="grid size-8 place-items-center rounded-xl bg-white/70 text-[#075a38]">
          <Icon className="size-4" />
        </div>
      </div>
      <div className="mt-5 font-display text-[30px] font-semibold tracking-tight text-[#0f2a3a]">{value}</div>
      <div className="mt-1 flex items-center gap-1 text-xs text-[#64748b]">
        <TrendingUp className="size-3 text-[#0b7a4b]" />{detail}
      </div>
    </div>
  )
}

function ProgressRing({ value, size = 108 }: { value: number; size?: number }) {
  const r = 43
  const c = 2 * Math.PI * r
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg className="size-full -rotate-90" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#dcecf5" strokeWidth="8" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="#28a9e8" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <div className="text-center">
          <div className="font-display text-[25px] font-semibold text-[#0f2a3a]">{value}%</div>
          <div className="text-[10px] uppercase tracking-[.12em] text-[#64748b]">complete</div>
        </div>
      </div>
    </div>
  )
}

export function TrainerDashboard() {
  const { profile } = useAuth()
  const [loading, setLoading] = useState(true)
  const [activeClientsCount, setActiveClientsCount] = useState(0)
  const [todayStats, setTodayStats] = useState({ total: 0, completed: 0 })
  const [yesterdayTotal, setYesterdayTotal] = useState(0)
  const [weeklyAdherence, setWeeklyAdherence] = useState<{ percent: number; due: number }>({ percent: 0, due: 0 })
  const [newClientsThisMonth, setNewClientsThisMonth] = useState(0)
  const [attentionItems, setAttentionItems] = useState<AttentionItem[]>([])
  const [recentActivity, setRecentActivity] = useState<any[]>([])
  const [useMockData] = useState(false) // Set to false for production
  const [pendingGoalReviews, setPendingGoalReviews] = useState<any[]>([])
  const [error, setError] = useState('')
  const [checkinSummary, setCheckinSummary] = useState<{ done: number; missing: { id: string; name: string; phone: string | null }[] } | null>(null)

  useEffect(() => {
    if (!profile) return
    loadDashboard()
  }, [profile])

  const loadDashboard = async () => {
    if (!profile) return
    
    // Mock data for testing (disabled in production)
    /*
    if (useMockData) {
      setActiveClientsCount(4)
      setTodayStats({ total: 6, completed: 4 })
      setAttentionItems([
        {
          clientId: '1',
          clientName: 'Sarah Johnson',
          avatarUrl: null,
          reason: 'missed_workout',
          details: 'Missed 2 workouts'
        },
        {
          clientId: '2',
          clientName: 'Mike Chen',
          avatarUrl: null,
          reason: 'no_activity',
          details: 'No activity for 5 days'
        },
        {
          clientId: '3',
          clientName: 'Emma Wilson',
          avatarUrl: null,
          reason: 'new_photo',
          details: 'New progress photo uploaded'
        }
      ])
      setRecentActivity([
        {
          id: '1',
          event_type: 'workout_completed',
          title: 'Sarah completed "Upper Body Strength"',
          created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
        },
        {
          id: '2',
          event_type: 'measurement_logged',
          title: 'Mike logged new measurements',
          created_at: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString()
        },
        {
          id: '3',
          event_type: 'photo_uploaded',
          title: 'Emma uploaded progress photo',
          created_at: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString()
        }
      ])
      
      setPendingGoalReviews([
        {
          id: 'goal-1',
          clientId: '5',
          clientName: 'New Client Smith',
          goal: 'Build muscle mass',
          startingWeight: '70.0',
          targetWeight: '75.0',
          timeline: '3-months',
          submittedAt: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString()
        }
      ])
      
      setLoading(false)
      return
    }
    */
    
    try {
      const { data: links } = await supabase
        .from('trainer_client_links')
        .select('client_id, started_at, client:profiles!client_id(id, full_name, avatar_url, phone)')
        .eq('trainer_id', profile.id)
        .eq('status', 'active')

      const activeClientsCount = links?.length || 0
      setActiveClientsCount(activeClientsCount)

      const clientIds = (links || []).map((l: any) => l.client_id)
      const today = todayISO()

      // Today's sessions
      const { data: todaySessions } = await supabase
        .from('workout_sessions')
        .select('*')
        .in('client_id', clientIds.length ? clientIds : ['00000000-0000-0000-0000-000000000000'])
        .eq('scheduled_date', today)

      const sessions = todaySessions || []
      setTodayStats({
        total: sessions.length,
        completed: sessions.filter((s: any) => s.status === 'completed').length,
      })

      const monthStart = toLocalISO(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
      setNewClientsThisMonth((links || []).filter((l: any) => l.started_at && l.started_at >= monthStart).length)

      // Last 7 days (incl. today) for weekly adherence and yesterday's comparison
      const { data: weekSessions } = await supabase
        .from('workout_sessions')
        .select('status, scheduled_date')
        .in('client_id', clientIds.length ? clientIds : ['00000000-0000-0000-0000-000000000000'])
        .gte('scheduled_date', toLocalISO(addDays(new Date(), -6)))
        .lte('scheduled_date', today)
      const week = weekSessions || []
      setWeeklyAdherence({ percent: adherencePercent(week), due: week.length })
      const yesterday = toLocalISO(addDays(new Date(), -1))
      setYesterdayTotal(week.filter((s: any) => s.scheduled_date === yesterday).length)

      // Count missed workouts per client
      const { data: missedSessions } = await supabase
        .from('workout_sessions')
        .select('client_id')
        .in('client_id', clientIds.length ? clientIds : ['00000000-0000-0000-0000-000000000000'])
        .lt('scheduled_date', today)
        .in('status', ['scheduled', 'in_progress'])

      const missedCountByClient = new Map<string, number>()
      ;(missedSessions || []).forEach((m: any) => {
        missedCountByClient.set(m.client_id, (missedCountByClient.get(m.client_id) || 0) + 1)
      })

      // Recent activity for follow-up detection
      const fourDaysAgo = addDays(new Date(), -4)
      const { data: recentClientActivity } = await supabase
        .from('activity_timeline')
        .select('client_id, created_at, event_type')
        .in('client_id', clientIds.length ? clientIds : ['00000000-0000-0000-0000-000000000000'])
        .order('created_at', { ascending: false })

      const lastActivityByClient = new Map<string, { date: string; type: string; daysInactive: number }>()
      ;(recentClientActivity || []).forEach((a: any) => {
        if (!lastActivityByClient.has(a.client_id)) {
          const daysInactive = Math.floor((new Date().getTime() - new Date(a.created_at).getTime()) / (24 * 60 * 60 * 1000))
          lastActivityByClient.set(a.client_id, { date: a.created_at, type: a.event_type, daysInactive })
        }
      })

      // New progress photos (last 24 hours)
      const oneDayAgo = addDays(new Date(), -1)
      const { data: recentPhotos } = await supabase
        .from('progress_photos')
        .select('client_id')
        .in('client_id', clientIds.length ? clientIds : ['00000000-0000-0000-0000-000000000000'])
        .gte('taken_at', toLocalISO(oneDayAgo))

      const recentPhotoClientIds = new Set((recentPhotos || []).map((p: any) => p.client_id))

      // Build attention items
      const items: AttentionItem[] = []
      ;(links || []).forEach((l: any) => {
        const missedCount = missedCountByClient.get(l.client_id) || 0
        const lastActivity = lastActivityByClient.get(l.client_id)
        const hasRecentPhoto = recentPhotoClientIds.has(l.client_id)

        if (missedCount >= 2) {
          items.push({
            clientId: l.client_id,
            clientName: l.client?.full_name || '',
            avatarUrl: l.client?.avatar_url,
            phone: l.client?.phone,
            reason: 'missed_workout',
            details: `Missed ${missedCount} workouts`,
          })
        } else if (lastActivity && lastActivity.daysInactive >= 4) {
          items.push({
            clientId: l.client_id,
            clientName: l.client?.full_name || '',
            avatarUrl: l.client?.avatar_url,
            phone: l.client?.phone,
            reason: 'no_activity',
            details: `No activity for ${lastActivity.daysInactive} days`,
          })
        } else if (hasRecentPhoto) {
          items.push({
            clientId: l.client_id,
            clientName: l.client?.full_name || '',
            avatarUrl: l.client?.avatar_url,
            reason: 'new_photo',
            details: 'New progress photo uploaded',
          })
        }
      })

      // This week's check-ins: flag tough weeks and list who hasn't checked in
      try {
        const weekStart = weekStartISO()
        const checkins = await fetchCheckins(clientIds, 500)
        if (checkins === null) setCheckinSummary(null)
        else {
          const thisWeek = checkins.filter((c) => c.week_start === weekStart)
          const done = new Set(thisWeek.map((c) => c.client_id))
          thisWeek.forEach((c) => {
            const flags = checkinFlags(c)
            const l: any = (links || []).find((x: any) => x.client_id === c.client_id)
            if (flags.length && l && !items.some((i) => i.clientId === c.client_id)) {
              items.push({ clientId: c.client_id, clientName: l.client?.full_name || '', avatarUrl: l.client?.avatar_url, phone: l.client?.phone, reason: 'checkin_flag', details: `Check-in: ${flags.join(', ').toLowerCase()}` })
            }
          })
          setCheckinSummary({
            done: done.size,
            missing: (links || []).filter((l: any) => !done.has(l.client_id)).map((l: any) => ({ id: l.client_id, name: l.client?.full_name || 'Client', phone: l.client?.phone ?? null })),
          })
        }
      } catch (err) {
        console.error('Check-ins failed to load:', err)
      }

      setAttentionItems(items.slice(0, 5))

      // Recent activity feed
      const { data: activity } = await supabase
        .from('activity_timeline')
        .select('*')
        .in('client_id', clientIds.length ? clientIds : ['00000000-0000-0000-0000-000000000000'])
        .order('created_at', { ascending: false })
        .limit(5)

      setRecentActivity(activity || [])

      // Client goals submitted during onboarding that still need a trainer review
      const { data: goals } = await supabase
        .from('client_goals')
        .select('*, client:profiles!client_id(full_name)')
        .in('client_id', clientIds.length ? clientIds : ['00000000-0000-0000-0000-000000000000'])
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
      setPendingGoalReviews(goals || [])
    } catch (err) {
      console.error('Dashboard error:', err)
      setError('Failed to load dashboard data. Please refresh the page.')
    } finally {
      setLoading(false)
    }
  }

  const reviewGoal = async (
    goal: any,
    action: 'confirm' | 'adjust' | 'reject',
    adjustedGoal?: string,
    feedback?: string,
  ) => {
    if (!profile) return
    const status = action === 'confirm' ? 'confirmed' : action === 'adjust' ? 'adjusted' : 'rejected'
    try {
      const { error: reviewError } = await supabase.from('goal_reviews').insert({
        goal_id: goal.id,
        trainer_id: profile.id,
        client_id: goal.client_id,
        action,
        adjusted_goal: adjustedGoal || null,
        feedback: feedback || null,
      })
      if (reviewError) throw reviewError
      const { error: goalError } = await supabase.from('client_goals').update({ status }).eq('id', goal.id)
      if (goalError) throw goalError
      if (action !== 'reject') {
        await supabase
          .from('trainer_client_links')
          .update({ goals: action === 'adjust' ? adjustedGoal : goal.goal })
          .eq('trainer_id', profile.id)
          .eq('client_id', goal.client_id)
      }
      setPendingGoalReviews((prev) => prev.filter((g) => g.id !== goal.id))
    } catch (err: any) {
      console.error('Goal review failed:', err)
      alert(`Could not save goal review: ${err?.message || 'Unknown error'}`)
    }
  }

  const getGreeting = () => {
    const hour = new Date().getHours()
    if (hour < 12) return 'GOOD MORNING'
    if (hour < 17) return 'GOOD AFTERNOON'
    return 'GOOD EVENING'
  }

  const getDayName = () => {
    return new Date().toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })
  }

  const getCompletionRate = () => {
    if (todayStats.total === 0) return 0
    return Math.round((todayStats.completed / todayStats.total) * 100)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Spinner size={40} />
      </div>
    )
  }

  const firstName = profile?.full_name?.split(' ')[0] || 'Coach'

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <p className="text-sm text-[#f3263a] bg-[#fde3e6] rounded-lg px-4 py-3 mb-4">{error}</p>
          <button onClick={loadDashboard} className="btn-primary">Retry</button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[.14em] text-[#1787c4]">{getDayName()}</p>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-[#0f2a3a]">
            {getGreeting()}, {firstName}.
          </h1>
          <p className="mt-2 text-sm text-[#64748b]">Who's on track, who needs you and who's improving.</p>
        </div>
        <Link to="/trainer/plans/new" className="flex w-fit items-center gap-2 rounded-xl bg-[#f3263a] px-4 py-3 text-xs font-semibold text-white shadow-lg shadow-[#f3263a]/10">
          <Plus className="size-4" />Create plan
        </Link>
      </div>

      {activeClientsCount === 0 && pendingGoalReviews.length === 0 && (
        <Hint
          title="Get started in 3 steps"
          icon={<Target className="size-5" />}
          action={<Link to="/trainer/clients" className="btn-primary">Invite a client</Link>}
        >
          <ol className="list-decimal space-y-0.5 pl-4">
            <li><b>Invite a client</b> from Clients. If the invite email doesn't arrive, copy the code and send it to them yourself.</li>
            <li><b>Review their goal.</b> It appears here once they finish their intake.</li>
            <li><b>Create a plan</b> for them and keep “Schedule sessions automatically” ticked.</li>
          </ol>
        </Hint>
      )}

      {profile && <TrainerWeeklyOverview trainerId={profile.id} />}

      {profile && <CoachingInsights trainerId={profile.id} />}

      <div className="grid gap-5 xl:grid-cols-[1.25fr_.75fr]">
        <section className="card p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Today's progress</h2>
              <p className="mt-1 text-xs text-[#64748b]">Your coaching rhythm, at a glance</p>
            </div>
            <Link to="/trainer/clients" className="text-xs font-semibold text-[#1787c4]">
              View clients <ArrowUpRight className="ml-1 inline size-3" />
            </Link>
          </div>
          <div className="mt-7 flex flex-col gap-6 md:flex-row md:items-center">
            <div className="flex items-center gap-6">
              <ProgressRing value={getCompletionRate()} />
              <div>
                <div className="text-3xl font-semibold text-[#0f2a3a]">
                  {todayStats.completed} <span className="text-base font-normal text-[#94a3b8]">/ {todayStats.total}</span>
                </div>
                <p className="mt-1 text-xs text-[#64748b]">sessions completed</p>
              </div>
            </div>
            <div className="h-px w-full shrink-0 bg-[#dceaf2] md:h-20 md:w-px" />
            <div className="flex flex-1 flex-col gap-4">
              <div className="flex items-center gap-3">
                <div className="grid size-10 place-items-center rounded-xl bg-[#d6f0e3] text-[#075a38]">
                  <TrendingUp className="size-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1e293b]">Completion rate</p>
                  <p className="text-xs text-[#64748b]">{getCompletionRate()}% today · {weeklyAdherence.percent}% this week</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="grid size-10 place-items-center rounded-xl bg-[#d4f4f9] text-[#0e7490]">
                  <Users className="size-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1e293b]">Client engagement</p>
                  <p className="text-xs text-[#64748b]">{attentionItems.length === 0 ? 'All on track' : `${attentionItems.length} need attention`}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {pendingGoalReviews.length > 0 && (
          <section className="card p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Pending goal reviews</h2>
                <p className="mt-1 text-xs text-[#64748b]">Clients waiting for goal confirmation</p>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="size-4 text-[#1787c4]" />
                <span className="text-xs font-semibold text-[#1787c4]">{pendingGoalReviews.length} pending</span>
              </div>
            </div>
            <div className="space-y-4">
              {pendingGoalReviews.map((goalRequest) => (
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
                  onConfirm={(feedback) => reviewGoal(goalRequest, 'confirm', undefined, feedback)}
                  onAdjust={(adjustedGoal, feedback) => reviewGoal(goalRequest, 'adjust', adjustedGoal, feedback)}
                  onReject={() => reviewGoal(goalRequest, 'reject')}
                />
              ))}
            </div>
          </section>
        )}

        <section className="card p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Needs attention</h2>
              <p className="mt-1 text-xs text-[#64748b]">Clients who need your help</p>
            </div>
            <Link to="/trainer/clients" className="text-xs font-semibold text-[#1787c4]">
              View all <ArrowUpRight className="ml-1 inline size-3" />
            </Link>
          </div>
          <div className="mt-6 space-y-3">
            {attentionItems.length > 0 ? (
              attentionItems.slice(0, 3).map((item) => (
                <div key={item.clientId} className="flex items-center gap-2 rounded-xl border border-[#e3eff6] pr-2 hover:bg-[#eef7fc] transition">
                <Link
                  to={`/trainer/clients/${item.clientId}`}
                  className="flex flex-1 items-center gap-4 p-4"
                >
                  <div className={`grid size-10 place-items-center rounded-full ${
                    item.reason === 'missed_workout' ? 'bg-[#fde3e6] text-[#f3263a]' :
                    item.reason === 'no_activity' ? 'bg-[#dff2fc] text-[#1787c4]' :
                    item.reason === 'checkin_flag' ? 'bg-[#fde3e6] text-[#f3263a]' :
                    'bg-[#d6f0e3] text-[#075a38]'
                  }`}>
                    {item.reason === 'missed_workout' ? '!' :
                     item.reason === 'no_activity' ? '⚠' :
                     item.reason === 'checkin_flag' ? <ClipboardCheck className="size-4" /> :
                     '📷'}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-[#1e293b]">{item.clientName}</p>
                    <p className="text-xs text-[#64748b]">{item.details}</p>
                  </div>
                  <ChevronRight className="size-4 text-[#94a3b8]" />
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
              ))
            ) : (
              <div className="flex items-center justify-center rounded-xl bg-[#eef7fc] p-8">
                <p className="text-sm text-[#64748b]">All clients are on track ✓</p>
              </div>
            )}
          </div>
        </section>

      </div>

      {checkinSummary && activeClientsCount > 0 && (
        <section className="card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Weekly check-ins</h2>
              <p className="mt-1 text-xs text-[#64748b]">{checkinSummary.done} of {activeClientsCount} clients checked in this week</p>
            </div>
            <div className="h-2 w-40 overflow-hidden rounded-full bg-[#dcecf5]">
              <div className="h-full rounded-full bg-[#28a9e8]" style={{ width: `${Math.round((checkinSummary.done / activeClientsCount) * 100)}%` }} />
            </div>
          </div>
          {checkinSummary.missing.length > 0 && [0, 5, 6].includes(new Date().getDay()) && (
            <div className="mt-5 flex flex-wrap gap-2">
              {checkinSummary.missing.slice(0, 8).map((c) => (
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
              {checkinSummary.missing.length > 8 && <span className="px-2 py-1.5 text-xs text-[#64748b]">+{checkinSummary.missing.length - 8} more</span>}
            </div>
          )}
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Today's sessions"
          value={String(todayStats.total).padStart(2, '0')}
          detail={
            todayStats.total === yesterdayTotal
              ? 'Same as yesterday'
              : `${Math.abs(todayStats.total - yesterdayTotal)} ${todayStats.total > yesterdayTotal ? 'more' : 'fewer'} than yesterday`
          }
          icon={CalendarDays}
        />
        <StatCard
          label="Weekly adherence"
          value={`${weeklyAdherence.percent}%`}
          detail={weeklyAdherence.due ? `${weeklyAdherence.due} sessions due in the last 7 days` : 'No sessions due this week'}
          icon={Target}
          accent="lavender"
        />
        <StatCard label="Active clients" value={String(activeClientsCount)} detail={`${newClientsThisMonth} new this month`} icon={Users} accent="peach" />
      </div>

      {recentActivity.length > 0 && (
        <section className="card p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Recent activity</h2>
              <p className="mt-1 text-xs text-[#64748b]">Latest updates from your clients</p>
            </div>
          </div>
          <div className="mt-6 space-y-3">
            {recentActivity.map((event) => (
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
