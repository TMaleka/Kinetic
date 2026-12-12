import { useEffect, useState } from 'react'
import { useParams, Link, useSearchParams } from 'react-router-dom'
import { ChevronRight, TrendingUp, Flame, Dumbbell, Plus, Target, Scale, MessageCircle, CalendarDays } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { Spinner } from '../../components/ui'
import { formatDate, formatRelative, fetchClientActivity, addActivityEvent, scheduleSessionsFromPlan, todayISO, toLocalISO, addDays, effectiveStatus, computeStreak, withSignedPhotoUrls } from '../../lib/queries'
import { createNotification } from '../../lib/notifications'
import { WeeklyActivityChart } from '../../components/WeeklyActivityChart'
import { ClientIntakeSummary } from '../../components/ClientIntakeSummary'
import { GoalTracker } from '../../components/GoalTracker'
import { intakeFromGoalRow } from '../../lib/intake'
import { TrainerCheckins } from '../../components/TrainerCheckins'
import { ProgressJourney } from '../../components/ProgressJourney'
import { WorkoutFeedback } from '../../components/WorkoutFeedback'
import { nudgeMessage, whatsappLink, type NudgeReason } from '../../lib/reminders'
import { fetchCheckins, type WeeklyCheckin } from '../../lib/checkins'
import { ADHERENCE_DAYS, buildClientSnapshot, dayLabel, goalStatusLabel } from '../../lib/clientStatus'
import { AttentionRow, ClientInitials, SectionCard, StatusBadges } from '../../components/TrainerUI'
import { MilestoneList, ProgrammeStatusBadge, TrainerProgrammeCard } from '../../components/GoalProgramme'
import { fetchProgramme, type ProgrammeView } from '../../lib/programme'
import { fetchGoalProgress, headlineMetric } from '../../lib/goalProgress'
import { fetchGoalHistory } from '../../lib/activeGoal'

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'progress', label: 'Progress' },
  { id: 'training', label: 'Training' },
  { id: 'checkins', label: 'Check-ins' },
] as const
type Tab = (typeof TABS)[number]['id']

function Tile({ label, value, detail, icon: Icon }: { label: string; value: string; detail: string; icon: typeof TrendingUp }) {
  return (
    <div className="rounded-2xl border border-[#e3eff6] bg-white p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748b]"><Icon className="size-3.5 text-[#1787c4]" />{label}</div>
      <p className="mt-1.5 font-display text-2xl font-semibold text-[#0f2a3a]">{value}</p>
      <p className="text-[11px] text-[#94a3b8]">{detail}</p>
    </div>
  )
}

export function ClientDetail() {
  const { clientId } = useParams<{ clientId: string }>()
  const { profile } = useAuth()
  const [client, setClient] = useState<any>(null)
  const [link, setLink] = useState<any>(null)
  const [showAllRecent, setShowAllRecent] = useState(false)
  const [sessions, setSessions] = useState<any[]>([])
  const [measurements, setMeasurements] = useState<any[]>([])
  const [photos, setPhotos] = useState<any[]>([])
  const [activity, setActivity] = useState<any[]>([])
  const [plans, setPlans] = useState<any[]>([])
  const [checkins, setCheckins] = useState<WeeklyCheckin[]>([])
  const [goalRows, setGoalRows] = useState<any[]>([])
  const [lastGoalMetric, setLastGoalMetric] = useState<string | null>(null)
  const [programme, setProgramme] = useState<ProgrammeView | null>(null)
  const [goalPct, setGoalPct] = useState<number | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const tab: Tab = TABS.find((t) => t.id === searchParams.get('tab'))?.id ?? 'overview'
  const focusSession = searchParams.get('session')
  const setTab = (t: Tab) => setSearchParams({ tab: t }, { replace: true })
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)
  const [showAddMeasurement, setShowAddMeasurement] = useState(false)
  const [showAssignPlan, setShowAssignPlan] = useState(false)
  const [availablePlans, setAvailablePlans] = useState<any[]>([])
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null)
  const [scheduleSessions, setScheduleSessions] = useState(true)
  const [startDate, setStartDate] = useState(todayISO())
  const [scheduling, setScheduling] = useState(false)
  const [measurementWeight, setMeasurementWeight] = useState('')
  const [measurementChest, setMeasurementChest] = useState('')
  const [measurementWaist, setMeasurementWaist] = useState('')

  useEffect(() => {
    if (!clientId) return
    setLoading(true)
    setShowAddMeasurement(false)
    setShowAssignPlan(false)
    loadData()
  }, [clientId])

  const loadData = async () => {
    if (!clientId || !profile) return
    try {
      const { data: clientData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', clientId)
        .maybeSingle()

      const { data: linkData } = await supabase
        .from('trainer_client_links')
        .select('*')
        .eq('trainer_id', profile.id)
        .eq('client_id', clientId)
        .maybeSingle()

      const { data: sessionData } = await supabase
        .from('workout_sessions')
        .select('*, session_logs(exercise_name, set_number, reps, weight, completed)')
        .eq('client_id', clientId)
        .order('scheduled_date', { ascending: false })

      const { data: measurementData } = await supabase
        .from('measurements')
        .select('*')
        .eq('client_id', clientId)
        .order('logged_at', { ascending: true })
        .order('created_at', { ascending: true })

      const { data: photoData } = await supabase
        .from('progress_photos')
        .select('*')
        .eq('client_id', clientId)
        .order('taken_at', { ascending: false })

      const { data: planData } = await supabase
        .from('workout_plans')
        .select('*')
        .eq('client_id', clientId)
        .order('created_at', { ascending: false })

      const [{ data: goalData }, { data: metricData }, checkinData, programmeData, goalProgress] = await Promise.all([
        supabase.from('client_goals').select('*').eq('client_id', clientId).order('created_at', { ascending: false }),
        supabase.from('goal_metrics').select('logged_at').eq('client_id', clientId).order('logged_at', { ascending: false }).limit(1),
        fetchCheckins([clientId], 8).catch(() => null),
        fetchProgramme(clientId).catch((err) => {
          console.error('Programme failed to load:', err)
          return null
        }),
        fetchGoalProgress(clientId).catch(() => null),
      ])
      setProgramme(programmeData)
      setGoalPct(goalProgress ? headlineMetric(goalProgress.defs, goalProgress.points)?.pct ?? null : null)
      setGoalRows(goalData || [])
      setLastGoalMetric(metricData?.[0]?.logged_at ?? null)
      setCheckins(checkinData || [])

      const activityData = await fetchClientActivity(clientId, 20)

      setClient(clientData)
      setLink(linkData)
      setSessions(sessionData || [])
      setMeasurements(measurementData || [])
      setPhotos(await withSignedPhotoUrls(photoData || []))
      setPlans(planData || [])
      setActivity(activityData || [])
      setRefreshKey((k) => k + 1)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const loadAvailablePlans = async () => {
    if (!profile) return
    try {
      const { data } = await supabase
        .from('workout_plans')
        .select('*')
        .eq('trainer_id', profile.id)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
      setAvailablePlans(data || [])
    } catch (err) {
      console.error(err)
    }
  }

  const handleAssignPlan = async () => {
    if (!selectedPlan || !clientId || !profile) return
    setScheduling(true)
    const previous = availablePlans.find((p) => p.id === selectedPlan)
    try {
      // Update plan to assign to client
      const { data: updatedPlan, error: updateError } = await supabase
        .from('workout_plans')
        .update({ client_id: clientId })
        .eq('id', selectedPlan)
        .select('*')
        .maybeSingle()

      if (updateError) throw updateError
      if (!updatedPlan) throw new Error('Plan could not be updated (not found or permission denied)')
      if (updatedPlan.weeks) {
        const { active } = await fetchGoalHistory(clientId).catch(() => ({ active: null as any }))
        const { error: progError } = await supabase
          .from('workout_plans')
          .update({ start_date: startDate, goal_id: active?.id ?? null, status_override: null, status_override_reason: null, status_override_at: null })
          .eq('id', selectedPlan)
        if (progError) throw progError
        if (previous?.client_id !== clientId || previous?.start_date !== startDate) {
          const { error: msError } = await supabase.from('programme_milestones').update({ actual: null, actual_at: null }).eq('plan_id', selectedPlan)
          if (msError) throw msError
        }
      }

      // Schedule sessions if requested
      if (scheduleSessions) {
        const result = await scheduleSessionsFromPlan(selectedPlan, clientId, profile.id, startDate)
        if (!result.success) {
          console.error('Failed to schedule sessions:', result.message)
          alert(`Plan assigned, but sessions could not be scheduled, so the client won't see any workouts yet. Error: ${result.message}`)
        }
      }

      const planTitle = availablePlans.find((p) => p.id === selectedPlan)?.title || 'a new workout plan'
      await createNotification(
        clientId,
        'plan_assigned',
        'New workout plan',
        `${profile.full_name || 'Your trainer'} assigned you "${planTitle}".`,
        { plan_id: selectedPlan },
      )

      // Log activity
      await addActivityEvent(
        clientId,
        profile.id,
        'plan_assigned',
        'Workout plan assigned',
        scheduleSessions ? 'Plan assigned and sessions scheduled' : 'Plan assigned',
      )

      setShowAssignPlan(false)
      setSelectedPlan(null)
      loadData()
    } catch (err) {
      console.error(err)
      alert(`Failed to assign plan: ${(err as { message?: string })?.message || 'Unknown error'}`)
    } finally {
      setScheduling(false)
    }
  }

  const handleOpenAssignPlan = () => {
    loadAvailablePlans()
    setShowAssignPlan(true)
  }

  useEffect(() => {
    if (loading || !focusSession || tab !== 'training') return
    const past = sessions.filter((s) => s.scheduled_date <= todayISO() || s.status === 'completed')
    if (past.findIndex((s) => s.id === focusSession) >= 5) setShowAllRecent(true)
    const t = window.setTimeout(() => document.getElementById(`session-${focusSession}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150)
    return () => window.clearTimeout(t)
  }, [loading, focusSession, tab, sessions])

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Spinner size={40} />
      </div>
    )
  }

  if (!client) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center px-6">
        <p className="text-body text-neutral-400 mb-4">Client not found</p>
        <Link to="/trainer/clients" className="btn-primary">Back to Clients</Link>
      </div>
    )
  }

  const snapshot = buildClientSnapshot({
    id: client.id,
    name: client.full_name,
    avatarUrl: client.avatar_url,
    phone: client.phone,
    startedAt: link?.started_at,
    sessions,
    checkins,
    goalRows,
    linkGoal: link?.goals,
    lastProgressLog: [measurements[measurements.length - 1]?.logged_at, lastGoalMetric].filter(Boolean).sort().pop() ?? null,
    programme,
  })
  const goal = snapshot.goal
  const intake = goal ? { goal: goal.row.goal, status: goal.status, details: intakeFromGoalRow(goal.row) } : null
  const completedSessions = sessions.filter((s) => s.status === 'completed').length
  const today = todayISO()
  const upcoming = sessions
    .filter((s) => s.scheduled_date >= today && s.status !== 'completed')
    .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
  const streak = computeStreak(sessions)

  const missedRecent = sessions.filter(
    (s) => effectiveStatus(s) === 'missed' && s.scheduled_date >= toLocalISO(addDays(new Date(), -7)),
  ).length
  const pastSessions = sessions.filter((s) => s.scheduled_date <= today || s.status === 'completed')
  const focusIndex = focusSession ? pastSessions.findIndex((s) => s.id === focusSession) : -1
  const recentSessions = pastSessions.slice(0, showAllRecent ? Math.max(30, focusIndex + 1) : 5)
  const awaitingFeedback = pastSessions
    .slice(0, 30)
    .filter((s) => s.status === 'completed' && s.trainer_id === profile?.id && !s.trainer_feedback).length
  const nudgeReason: NudgeReason = missedRecent > 0 ? 'missed_workout' : 'general'

  const metric = (key: 'body_weight' | 'waist' | 'chest', label: string, unit: string, lowerIsBetter: boolean) => {
    const rows = measurements.filter((m) => m[key] != null)
    if (!rows.length) return null
    const first = Number(rows[0][key])
    const latest = Number(rows[rows.length - 1][key])
    return { label, unit, first, latest, change: latest - first, lowerIsBetter }
  }
  const bodyMetrics = [metric('body_weight', 'Weight', 'kg', true), metric('waist', 'Waist', 'cm', true), metric('chest', 'Chest', 'cm', false)].filter(Boolean) as {
    label: string; unit: string; first: number; latest: number; change: number; lowerIsBetter: boolean
  }[]

  const actionClass = 'flex items-center justify-center gap-1.5 rounded-xl border border-[#d9e9f2] bg-white px-2 py-2.5 text-xs font-semibold text-[#334155] hover:bg-[#eef7fc]'

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <Link to="/trainer/clients" className="flex w-fit items-center gap-2 text-xs font-semibold text-[#1787c4]">
        ← Back to clients
      </Link>
      <div className="flex items-center gap-4">
        <ClientInitials name={client.full_name} url={client.avatar_url} size="size-14" />
        <div className="min-w-0">
          <h1 className="truncate font-display text-2xl font-semibold tracking-tight text-[#0f2a3a]">{client.full_name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <StatusBadges status={snapshot.status} improving={snapshot.improving} />
            {goal && (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${goal.status === 'pending' ? 'bg-[#fff1d6] text-[#b45309]' : 'bg-[#eef4f8] text-[#475569]'}`}>
                {goalStatusLabel(goal.status)}
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-xs text-[#64748b]">
            {goal ? goal.label : 'No goal yet'} · Member since {new Date(client.created_at).toLocaleDateString('en-ZA', { month: 'short', year: 'numeric' })}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <a
          href={whatsappLink(client.phone, nudgeMessage(nudgeReason, client.full_name, profile?.full_name || ''))}
          target="_blank"
          rel="noreferrer"
          title={client.phone ? `WhatsApp ${client.phone}` : "No phone number on the client's profile. WhatsApp will ask you to pick the contact."}
          className={actionClass}
        >
          <MessageCircle className="size-4 text-[#1787c4]" />{nudgeReason === 'missed_workout' ? 'Nudge' : 'WhatsApp'}
        </a>
        <button onClick={() => setShowAddMeasurement(true)} className={actionClass}>
          <Scale className="size-4 text-[#1787c4]" />Log measurement
        </button>
        <button onClick={handleOpenAssignPlan} className="flex items-center justify-center gap-1.5 rounded-xl bg-[#f3263a] px-2 py-2.5 text-xs font-semibold text-white hover:bg-[#d91f31]">
          <Plus className="size-4" />Assign workout
        </button>
      </div>

      <div role="tablist" aria-label="Client sections" className="sticky top-[65px] z-30 -mx-1 grid grid-cols-4 gap-1 rounded-2xl border border-[#d9e9f2] bg-white p-1 shadow-sm">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`relative rounded-xl py-2 text-xs font-semibold transition ${tab === t.id ? 'bg-[#075a38] text-white' : 'text-[#64748b] hover:bg-[#eef7fc]'}`}
          >
            {t.label}
            {t.id === 'checkins' && snapshot.checkinToReview && <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-[#f3263a]" />}
          </button>
        ))}
      </div>

      <div className={tab === 'overview' ? 'flex flex-col gap-5' : 'hidden'}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Tile
              label="Adherence"
              value={snapshot.adherence.percent !== null ? `${snapshot.adherence.percent}%` : '—'}
              detail={`${snapshot.adherence.done} of ${snapshot.adherence.due} due · ${ADHERENCE_DAYS / 7} weeks`}
              icon={TrendingUp}
            />
            <Tile label="This week" value={snapshot.week.scheduled ? `${snapshot.week.done}/${snapshot.week.scheduled}` : '—'} detail="workouts done" icon={CalendarDays} />
            <Tile label="New PBs" value={String(snapshot.week.prs.length)} detail="this week" icon={Target} />
            <Tile label="Streak" value={`${streak} ${streak === 1 ? 'day' : 'days'}`} detail="in a row with a workout" icon={Flame} />
          </div>

          {programme && <TrainerProgrammeCard key={`${programme.plan.id}:${programme.status}:${programme.overrideReason}`} p={programme} goalPct={goalPct} onChange={loadData} />}

          <SectionCard title="Next coaching action">
            {snapshot.attention.length ? (
              <div className="space-y-2">{snapshot.attention.map((item) => <AttentionRow key={item.key} item={item} showName={false} />)}</div>
            ) : (
              <p className="rounded-xl bg-[#eef7fc] p-4 text-sm text-[#64748b]">
                Nothing waiting for you. {snapshot.nextWorkout ? `Next workout: ${dayLabel(snapshot.nextWorkout)}.` : 'No upcoming workouts. Tap Assign workout to schedule some.'}
              </p>
            )}
            {snapshot.insights.length > 0 && (
              <ul className="mt-4 space-y-1 text-xs text-[#475569]">
                {snapshot.insights.map((i) => (
                  <li key={i.text} className="flex gap-2">
                    <span className={i.tone === 'behind' ? 'text-[#f3263a]' : i.tone === 'improving' ? 'text-[#075a38]' : 'text-[#1787c4]'}>●</span>
                    {i.text}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          {intake && (
            <SectionCard title="Client intake" subtitle={intake.goal} action={<span className="badge bg-[#e0f3fc] text-[#1787c4]">Goal {intake.status}</span>}>
              {intake.details ? (
                <ClientIntakeSummary details={intake.details} />
              ) : (
                <p className="text-sm text-[#64748b]">This client onboarded before the detailed intake was added.</p>
              )}
            </SectionCard>
          )}

          {activity.length > 0 && (
            <SectionCard title="Recent activity" subtitle="Latest updates and events">
              <div className="space-y-2">
                {activity.slice(0, 5).map((event) => (
                  <div key={event.id} className="flex items-center gap-3 rounded-xl border border-[#e3eff6] p-3">
                    <div className={`grid size-9 place-items-center rounded-xl ${
                      event.event_type === 'workout_completed' ? 'bg-[#d6f0e3] text-[#075a38]' :
                      event.event_type === 'measurement_logged' ? 'bg-[#dff2fc] text-[#1787c4]' :
                      event.event_type === 'photo_uploaded' ? 'bg-[#d4f4f9] text-[#0e7490]' :
                      'bg-[#f1f5f9] text-[#64748b]'
                    }`}>
                      {event.event_type === 'workout_completed' ? <TrendingUp className="size-4" /> :
                       event.event_type === 'measurement_logged' ? <Target className="size-4" /> :
                       event.event_type === 'photo_uploaded' ? <Dumbbell className="size-4" /> :
                       <Flame className="size-4" />}
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-[#1e293b]">{event.title}</p>
                      <p className="text-xs text-[#64748b]">{formatRelative(event.created_at)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
      </div>

      <div className={tab === 'progress' ? 'flex flex-col gap-5' : 'hidden'}>
          <SectionCard title="Starting point and now" subtitle="Body measurements">
            {bodyMetrics.length ? (
              <div className="grid gap-2 sm:grid-cols-3">
                {bodyMetrics.map((m) => {
                  const good = m.change === 0 ? null : m.lowerIsBetter ? m.change < 0 : m.change > 0
                  return (
                    <div key={m.label} className="rounded-xl bg-[#eef7fc] p-3">
                      <p className="text-xs text-[#64748b]">{m.label}</p>
                      <p className="text-lg font-semibold text-[#0f2a3a]">{m.latest}{m.unit}</p>
                      <p className={`text-xs font-semibold ${good === null ? 'text-[#94a3b8]' : good ? 'text-[#075a38]' : 'text-[#1787c4]'}`}>
                        {m.change === 0 ? 'No change' : `${m.change < 0 ? '↓' : '↑'} ${Math.abs(m.change).toFixed(1)}${m.unit}`} · from {m.first}{m.unit}
                      </p>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="rounded-xl bg-[#eef7fc] p-4 text-sm text-[#64748b]">No measurements yet. Tap Log measurement to add a starting point.</p>
            )}
          </SectionCard>
          {programme && (
            <SectionCard title="Milestones" subtitle={`Planned vs actual · ${programme.plan.title}`} action={<ProgrammeStatusBadge p={programme} />}>
              <MilestoneList p={programme} editable onChange={loadData} />
            </SectionCard>
          )}
          {clientId && <GoalTracker clientId={clientId} refreshKey={refreshKey} />}
          {clientId && <ProgressJourney clientId={clientId} viewer="trainer" refreshKey={refreshKey} />}
          <WeeklyActivityChart sessions={sessions} />
          {photos.length > 0 && (
            <SectionCard title="Progress photos" subtitle="Visual progress over time">
              <div className="grid grid-cols-2 gap-3">
                {photos.slice(0, 4).map((photo) => (
                  <div key={photo.id} className="aspect-square overflow-hidden rounded-2xl bg-[#eef7fc]">
                    <img src={photo.display_url} alt={photo.caption || 'Progress photo'} className="h-full w-full object-cover" />
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
      </div>

      <div className={tab === 'training' ? 'flex flex-col gap-5' : 'hidden'}>
          <SectionCard title="Assigned plans" subtitle={`${completedSessions} workouts completed · ${upcoming.length} upcoming`}>
            {plans.length > 0 ? (
              <div className="space-y-2">
                {plans.map((plan) => (
                  <Link key={plan.id} to={`/trainer/plans/${plan.id}/edit`} className="flex items-center gap-3 rounded-xl border border-[#e3eff6] p-3 transition hover:bg-[#eef7fc]">
                    <div className="grid size-9 place-items-center rounded-xl bg-[#d6f0e3] text-[#075a38]"><Dumbbell className="size-4" /></div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-[#1e293b]">{plan.title}</p>
                      <p className="text-xs text-[#64748b]">{plan.weeks ? `${plan.weeks}-week goal programme · ` : ''}Assigned {formatDate(plan.updated_at || plan.created_at)}</p>
                    </div>
                    <ChevronRight className="size-4 text-[#94a3b8]" />
                  </Link>
                ))}
              </div>
            ) : (
              <p className="rounded-xl bg-[#eef7fc] p-4 text-sm text-[#64748b]">No plans assigned yet. Tap “Assign workout” above to pick a plan and start date. The sessions then appear in your client's app.</p>
            )}
          </SectionCard>

          <SectionCard title="Upcoming workouts">
            {upcoming.length ? (
              <div className="space-y-2">
                {upcoming.slice(0, 5).map((s) => (
                  <div key={s.id} className="flex items-center gap-3 rounded-xl border border-[#e3eff6] p-3">
                    <div className="grid size-9 place-items-center rounded-xl bg-[#e0f2fb] text-[#1787c4]"><CalendarDays className="size-4" /></div>
                    <p className="flex-1 text-sm font-semibold text-[#1e293b]">{s.title}</p>
                    <span className="text-xs text-[#64748b]">{dayLabel(s.scheduled_date)}</span>
                  </div>
                ))}
                {upcoming.length > 5 && <p className="text-center text-xs text-[#64748b]">+{upcoming.length - 5} more scheduled</p>}
              </div>
            ) : (
              <p className="rounded-xl bg-[#eef7fc] p-4 text-sm text-[#64748b]">Nothing scheduled. Tap Assign workout to add a plan.</p>
            )}
          </SectionCard>

          {pastSessions.length > 0 && (
            <SectionCard
              title="Workout history"
              subtitle={awaitingFeedback > 0 ? `${awaitingFeedback} completed workout${awaitingFeedback === 1 ? '' : 's'} waiting for your feedback` : 'Latest session history'}
            >
              <div className="space-y-2">
                {recentSessions.map((session) => ({ ...session, status: effectiveStatus(session) })).map((s) => (
                  <div
                    key={s.id}
                    id={`session-${s.id}`}
                    className={`scroll-mt-32 rounded-xl border p-3 ${focusSession === s.id ? 'border-[#28a9e8] ring-2 ring-[#28a9e8]/30' : 'border-[#e3eff6]'}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`grid size-9 place-items-center rounded-xl ${
                        s.status === 'completed' ? 'bg-[#d6f0e3] text-[#075a38]' :
                        s.status === 'missed' ? 'bg-[#fde3e6] text-[#f3263a]' :
                        'bg-[#f1f5f9] text-[#64748b]'
                      }`}>
                        {s.status === 'completed' ? <TrendingUp className="size-4" /> : s.status === 'missed' ? <Target className="size-4" /> : <Dumbbell className="size-4" />}
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-[#1e293b]">{s.title}</p>
                        <p className="text-xs text-[#64748b]">{formatDate(s.scheduled_date)}</p>
                      </div>
                      <span className={`badge ${s.status === 'completed' ? 'badge-lime' : s.status === 'missed' ? 'badge-error' : 'bg-[#f1f5f9] text-[#64748b]'}`}>
                        {s.status.replace('_', ' ')}
                      </span>
                    </div>
                    {s.status === 'completed' && s.trainer_id === profile?.id && <WorkoutFeedback session={s} onSaved={loadData} />}
                  </div>
                ))}
                {pastSessions.length > 5 && (
                  <button onClick={() => setShowAllRecent((v) => !v)} className="w-full py-2 text-xs font-semibold text-[#1787c4] hover:underline">
                    {showAllRecent ? 'Show fewer' : 'Show more workouts'}
                  </button>
                )}
              </div>
            </SectionCard>
          )}
      </div>

      {clientId && (
        <div className={tab === 'checkins' ? '' : 'hidden'}>
          <TrainerCheckins clientId={clientId} clientName={client.full_name} clientPhone={client.phone} onChange={loadData} active={tab === 'checkins'} />
        </div>
      )}

      {/* Add Measurement Modal */}
      {showAddMeasurement && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-6 z-50">
          <div className="card p-6 max-w-sm w-full">
            <h2 className="font-display text-xl font-semibold text-[#0f2a3a] mb-6">Log measurement</h2>
            <div className="space-y-4">
              <div>
                <label className="label">Weight (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  value={measurementWeight}
                  onChange={(e) => setMeasurementWeight(e.target.value)}
                  className="input"
                  placeholder="0"
                />
              </div>
              <div>
                <label className="label">Chest (cm)</label>
                <input
                  type="number"
                  step="0.1"
                  value={measurementChest}
                  onChange={(e) => setMeasurementChest(e.target.value)}
                  className="input"
                  placeholder="0"
                />
              </div>
              <div>
                <label className="label">Waist (cm)</label>
                <input
                  type="number"
                  step="0.1"
                  value={measurementWaist}
                  onChange={(e) => setMeasurementWaist(e.target.value)}
                  className="input"
                  placeholder="0"
                />
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setShowAddMeasurement(false)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button
                  onClick={async () => {
                    const data: any = { client_id: clientId }
                    if (measurementWeight.trim()) data.body_weight = parseFloat(measurementWeight)
                    if (measurementChest.trim()) data.chest = parseFloat(measurementChest)
                    if (measurementWaist.trim()) data.waist = parseFloat(measurementWaist)
                    
                    if (Object.keys(data).length > 1) {
                      const { error } = await supabase.from('measurements').insert(data)
                      if (error) {
                        alert(`Failed to save measurement: ${error.message}`)
                        return
                      }
                      await addActivityEvent(clientId!, profile?.id || null, 'measurement_logged', 'Trainer logged new measurements')
                      setShowAddMeasurement(false)
                      setMeasurementWeight('')
                      setMeasurementChest('')
                      setMeasurementWaist('')
                      loadData()
                    }
                  }}
                  disabled={!measurementWeight.trim() && !measurementChest.trim() && !measurementWaist.trim()}
                  className="btn-primary flex-1"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Assign Plan Modal */}
      {showAssignPlan && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-6 z-50">
          <div className="card p-6 max-w-md w-full">
            <h2 className="font-display text-xl font-semibold text-[#0f2a3a] mb-6">Assign workout plan</h2>
            
            {availablePlans.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-sm text-[#64748b] mb-4">
                  No workout plans available. Create one first.
                </p>
                <Link
                  to="/trainer/plans/new"
                  className="btn-primary"
                  onClick={() => setShowAssignPlan(false)}
                >
                  Create plan
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="label">Select plan</label>
                  <select
                    value={selectedPlan || ''}
                    onChange={(e) => setSelectedPlan(e.target.value)}
                    className="w-full rounded-xl border border-[#d9e9f2] bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#68d6e8]"
                  >
                    <option value="">Choose a plan...</option>
                    {availablePlans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="scheduleSessions"
                    checked={scheduleSessions}
                    onChange={(e) => setScheduleSessions(e.target.checked)}
                    className="w-5 h-5 rounded"
                  />
                  <label htmlFor="scheduleSessions" className="text-sm text-[#1e293b]">
                    Schedule sessions automatically
                  </label>
                </div>

                {scheduleSessions && (
                  <div>
                    <label className="label">Start date</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded-xl border border-[#d9e9f2] bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#68d6e8]"
                    />
                  </div>
                )}

                <div className="flex gap-3 mt-6">
                  <button
                    onClick={() => setShowAssignPlan(false)}
                    className="btn-secondary flex-1"
                    disabled={scheduling}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleAssignPlan}
                    disabled={!selectedPlan || scheduling}
                    className="btn-primary flex-1"
                  >
                    {scheduling ? 'Assigning...' : 'Assign'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
