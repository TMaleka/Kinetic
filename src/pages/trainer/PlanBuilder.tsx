import { useEffect, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, Plus, Trash2, GripVertical, Save, Dumbbell, ChevronDown, ChevronUp, Calendar, X, Flag } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { Spinner, Modal, Badge } from '../../components/ui'
import { addDays, fetchTrainerClients, parseLocalDate, scheduleSessionsFromPlan, todayISO } from '../../lib/queries'
import { fetchGoalHistory } from '../../lib/activeGoal'
import { intakeFromGoalRow } from '../../lib/intake'
import { metricsForGoal, type MetricDef } from '../../lib/goalMetrics'
import { MEASURE_LABEL, MEASURE_UNIT, type Milestone, type MilestoneMeasure, type Phase } from '../../lib/programme'
import { createNotification } from '../../lib/notifications'

type Day = {
  id?: string
  title: string
  day_order: number
  notes?: string
  week_day?: number | null
  exercises: Exercise[]
}

type Exercise = {
  id?: string
  name: string
  target_sets: number
  target_reps: number
  target_weight: number
  rest_seconds: number
  notes?: string
  exercise_order: number
  target_distance_km?: number | null
  target_duration_min?: number | null
}

const isCardio = (ex: Exercise) => ex.target_distance_km != null || ex.target_duration_min != null

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function suggestedPhases(weeks: number): Phase[] {
  if (weeks < 4) return [{ name: 'Build', from: 1, to: weeks }]
  const taper = weeks >= 8 ? Math.max(1, Math.round(weeks / 6)) : 1
  const peak = Math.max(1, Math.round(weeks / 6))
  const rest = weeks - taper - peak
  const foundation = Math.ceil(rest / 2)
  return [
    { name: 'Foundation', from: 1, to: foundation },
    { name: 'Development', from: foundation + 1, to: rest },
    { name: 'Peak', from: rest + 1, to: rest + peak },
    { name: 'Taper', from: rest + peak + 1, to: weeks },
  ].filter((ph) => ph.to >= ph.from)
}

const EXERCISE_SUGGESTIONS = [
  'Bench Press', 'Squat', 'Deadlift', 'Overhead Press', 'Barbell Row',
  'Pull-up', 'Dip', 'Lunge', 'Romanian Deadlift', 'Leg Press',
  'Dumbbell Curl', 'Tricep Extension', 'Lat Pulldown', 'Cable Row',
  'Leg Curl', 'Calf Raise', 'Plank', 'Hanging Leg Raise', 'Russian Twist',
  'Hip Thrust', 'Face Pull', 'Lateral Raise', 'Push-up', 'Mountain Climbers',
  'Kettlebell Swing', 'Box Jump', 'Burpee', 'Thruster', 'Clean', 'Snatch',
]

export function PlanBuilder() {
  const { planId } = useParams<{ planId: string }>()
  const isEdit = !!planId
  const navigate = useNavigate()
  const { profile } = useAuth()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [days, setDays] = useState<Day[]>([])
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [expandedDay, setExpandedDay] = useState<number | null>(0)
  const [showExercisePicker, setShowExercisePicker] = useState<number | null>(null)
  const [clients, setClients] = useState<any[]>([])
  const [selectedClient, setSelectedClient] = useState<string | null>(null)
  const [scheduleSessions, setScheduleSessions] = useState(true) // Auto-schedule by default
  const [startDate, setStartDate] = useState(todayISO())
  const [isProgramme, setIsProgramme] = useState(false)
  const [wasProgramme, setWasProgramme] = useState(false)
  const [weeks, setWeeks] = useState(12)
  const [startingPoint, setStartingPoint] = useState('')
  const [phases, setPhases] = useState<Phase[]>([])
  const [milestones, setMilestones] = useState<Milestone[]>([])
  const [planClientId, setPlanClientId] = useState<string | null>(null)
  const [planStart, setPlanStart] = useState<string | null>(null)
  const [goalRow, setGoalRow] = useState<any>(null)
  const goalClient = isEdit ? planClientId : selectedClient

  useEffect(() => {
    setGoalRow(null)
    if (!goalClient) return
    fetchGoalHistory(goalClient).then(({ active }) => setGoalRow(active)).catch((err) => console.error(err))
  }, [goalClient])

  const goalMetrics: MetricDef[] = goalRow ? metricsForGoal(intakeFromGoalRow(goalRow), goalRow) : []
  const programmeStart = isEdit ? planStart : selectedClient && scheduleSessions ? startDate : null

  useEffect(() => {
    if (planId) loadPlan()
    loadClients()
  }, [planId])

  const loadClients = async () => {
    if (!profile) return
    try {
      const data = await fetchTrainerClients(profile.id)
      setClients(data || [])
    } catch (err) {
      console.error(err)
    }
  }

  const loadPlan = async () => {
    try {
      const { data: plan } = await supabase
        .from('workout_plans')
        .select('*')
        .eq('id', planId)
        .maybeSingle()

      if (plan) {
        setTitle(plan.title)
        setDescription(plan.description || '')
        setPlanClientId(plan.client_id)
        setPlanStart(plan.start_date || null)
        if (plan.weeks) {
          setIsProgramme(true)
          setWasProgramme(true)
          setWeeks(plan.weeks)
          setStartingPoint(plan.starting_point || '')
          setPhases(plan.phases || [])
          const { data: ms, error: msError } = await supabase.from('programme_milestones').select('*').eq('plan_id', planId).order('week')
          if (msError) {
            alert(`Could not load this programme's milestones, so it can't be edited safely right now. Please try again. (${msError.message})`)
            navigate('/trainer/plans')
            return
          }
          setMilestones(ms || [])
        }
      }

      const { data: planDays } = await supabase
        .from('plan_days')
        .select('*')
        .eq('plan_id', planId)
        .order('day_order', { ascending: true })

      const loadedDays: Day[] = []
      for (const pd of planDays || []) {
        const { data: exercises } = await supabase
          .from('plan_exercises')
          .select('*')
          .eq('plan_day_id', pd.id)
          .order('exercise_order', { ascending: true })
        loadedDays.push({
          id: pd.id,
          title: pd.title,
          day_order: pd.day_order,
          notes: pd.notes,
          week_day: pd.week_day ?? null,
          exercises: (exercises || []).map((ex) => ({
            id: ex.id,
            name: ex.name,
            target_sets: ex.target_sets,
            target_reps: ex.target_reps,
            target_weight: ex.target_weight,
            rest_seconds: ex.rest_seconds,
            notes: ex.notes,
            exercise_order: ex.exercise_order,
            target_distance_km: ex.target_distance_km ?? null,
            target_duration_min: ex.target_duration_min ?? null,
          })),
        })
      }
      setDays(loadedDays)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const addDay = () => {
    setDays([
      ...days,
      {
        title: `Day ${days.length + 1}`,
        day_order: days.length,
        week_day: Math.min(days.length, 6),
        exercises: [],
      },
    ])
    setExpandedDay(days.length)
  }

  const removeDay = (index: number) => {
    setDays(days.filter((_, i) => i !== index).map((d, i) => ({ ...d, day_order: i })))
  }

  const addExercise = (dayIndex: number, name: string) => {
    const newExercise: Exercise = {
      name,
      target_sets: 3,
      target_reps: 10,
      target_weight: 0,
      rest_seconds: 60,
      exercise_order: days[dayIndex].exercises.length,
    }
    const updated = [...days]
    updated[dayIndex].exercises.push(newExercise)
    setDays(updated)
    setShowExercisePicker(null)
  }

  const updateExercise = (dayIndex: number, exIndex: number, field: keyof Exercise, value: any) => {
    const updated = [...days]
    ;(updated[dayIndex].exercises[exIndex] as any)[field] = value
    setDays(updated)
  }

  const removeExercise = (dayIndex: number, exIndex: number) => {
    const updated = [...days]
    updated[dayIndex].exercises.splice(exIndex, 1)
    setDays(updated)
  }

  const handleSave = async () => {
    if (!profile || !title.trim()) return
    if (days.length === 0) {
      alert('Please add at least one day to your workout plan')
      return
    }
    if (isProgramme) {
      if (!weeks || weeks < 1 || weeks > 52) return alert('Programme length must be between 1 and 52 weeks')
      if (phases.some((ph) => !ph.name.trim() || ph.from < 1 || ph.to > weeks || ph.from > ph.to)) return alert(`Each phase needs a name and weeks between 1 and ${weeks}`)
      if (milestones.some((m) => !m.title.trim() || m.week < 1 || m.week > weeks)) return alert(`Each milestone needs a title and a week between 1 and ${weeks}`)
    }
    const programmeFields = isProgramme
      ? { weeks, phases: phases.length ? phases : null, starting_point: startingPoint.trim() || null }
      : wasProgramme
        ? { weeks: null, phases: null, starting_point: null, start_date: null, goal_id: null, status_override: null, status_override_reason: null, status_override_at: null }
        : {}
    const hasProgrammeColumns = isProgramme || wasProgramme
    setSaving(true)
    try {
      let currentPlanId = planId

      if (isEdit) {
        const { error: updateError } = await supabase
          .from('workout_plans')
          .update({ title, description: description || null, ...programmeFields, ...(isProgramme && planClientId && !planStart ? { start_date: todayISO(), goal_id: goalRow?.id ?? null } : {}) })
          .eq('id', planId)
        if (updateError) throw updateError
      } else {
        const { data: newPlan, error: insertError } = await supabase
          .from('workout_plans')
          .insert({
            trainer_id: profile.id,
            client_id: selectedClient || null, // Assign to client if selected, otherwise null for template
            title,
            description: description || null,
            status: 'active',
            ...programmeFields,
            ...(isProgramme && selectedClient ? { start_date: scheduleSessions ? startDate : todayISO(), goal_id: goalRow?.id ?? null } : {}),
          })
          .select()
          .maybeSingle()
        if (insertError) throw insertError
        currentPlanId = newPlan?.id
      }

      if (!currentPlanId) throw new Error('Plan was not saved')

      // Update days in place so scheduled sessions keep their link to the plan day
      const { data: existingDays, error: existingError } = isEdit
        ? await supabase.from('plan_days').select('id').eq('plan_id', currentPlanId)
        : { data: [] as { id: string }[], error: null }
      if (existingError) throw existingError
      // Checked before days are replaced, since deleting a day unlinks its sessions
      const { count: scheduled } = isEdit && isProgramme && planClientId && planStart && existingDays?.length
        ? await supabase.from('workout_sessions').select('id', { count: 'exact', head: true }).eq('client_id', planClientId).in('plan_day_id', existingDays.map((d) => d.id))
        : { count: 0 }
      const keep = new Set(days.map((d) => d.id).filter(Boolean))
      for (const d of existingDays || []) {
        if (keep.has(d.id)) continue
        const { error } = await supabase.from('plan_days').delete().eq('id', d.id)
        if (error) throw error
      }
      const insertedDayIds: string[] = []
      for (const day of days) {
        const row = {
          plan_id: currentPlanId,
          title: day.title,
          day_order: day.day_order,
          notes: day.notes || null,
          ...(hasProgrammeColumns ? { week_day: isProgramme ? day.week_day ?? Math.min(day.day_order, 6) : null } : {}),
        }
        let dayId = day.id && (existingDays || []).some((d) => d.id === day.id) ? day.id : undefined
        if (dayId) {
          const { error } = await supabase.from('plan_days').update(row).eq('id', dayId)
          if (error) throw error
          const { error: delError } = await supabase.from('plan_exercises').delete().eq('plan_day_id', dayId)
          if (delError) throw delError
        } else {
          const { data: newDay, error: dayError } = await supabase.from('plan_days').insert(row).select().maybeSingle()
          if (dayError) throw dayError
          if (!newDay) continue
          dayId = newDay.id as string
        }
        insertedDayIds.push(dayId)
        if (day.exercises.length > 0) {
          const { error: exError } = await supabase.from('plan_exercises').insert(
            day.exercises.map((ex) => ({
              plan_day_id: dayId,
              name: ex.name,
              target_sets: ex.target_sets,
              target_reps: ex.target_reps,
              target_weight: ex.target_weight,
              rest_seconds: ex.rest_seconds,
              notes: ex.notes || null,
              exercise_order: ex.exercise_order,
              ...(isCardio(ex) ? { target_distance_km: ex.target_distance_km ?? null, target_duration_min: ex.target_duration_min ?? null } : {}),
            })),
          )
          if (exError) throw exError
        }
      }
      if (hasProgrammeColumns) {
        const { data: oldMs, error: msError } = await supabase.from('programme_milestones').select('id').eq('plan_id', currentPlanId)
        if (msError) throw msError
        const keepMs = new Set(isProgramme ? milestones.map((m) => m.id).filter(Boolean) : [])
        const drop = (oldMs || []).filter((m) => !keepMs.has(m.id)).map((m) => m.id)
        if (drop.length) {
          const { error } = await supabase.from('programme_milestones').delete().in('id', drop)
          if (error) throw error
        }
        for (const m of isProgramme ? milestones : []) {
          const row = {
            plan_id: currentPlanId,
            week: m.week,
            title: m.title.trim(),
            measure: m.measure,
            exercise: ['distance', 'weight', 'duration'].includes(m.measure) ? m.exercise?.trim() || null : null,
            metric_key: m.measure === 'goal_metric' ? m.metric_key || null : null,
            target: m.target ?? null,
            unit: m.unit || null,
            lower_is_better: !!m.lower_is_better,
          }
          const { error } = m.id ? await supabase.from('programme_milestones').update(row).eq('id', m.id) : await supabase.from('programme_milestones').insert(row)
          if (error) throw error
        }
      }
      // Schedule sessions if client is selected (required for client to see workouts)
      if (!isEdit && selectedClient && scheduleSessions && insertedDayIds.length > 0) {
        const result = await scheduleSessionsFromPlan(currentPlanId, selectedClient, profile.id, startDate)
        if (!result.success) {
          console.error('Failed to schedule sessions:', result.message)
          alert(`Warning: Sessions could not be scheduled automatically. Error: ${result.message}`)
        }
      }

      if (scheduled) {
        const result = await scheduleSessionsFromPlan(currentPlanId, planClientId!, profile.id, planStart!, { prune: true })
        if (!result.success) alert(`Warning: The client's schedule could not be updated. Error: ${result.message}`)
      }

      if (!isEdit && selectedClient) {
        await createNotification(
          selectedClient,
          'plan_assigned',
          'New workout plan',
          `${profile.full_name || 'Your trainer'} assigned you "${title}".`,
          { plan_id: currentPlanId },
        )
      }

      navigate('/trainer/plans')
    } catch (err) {
      console.error('Error saving plan:', err)
      alert(`Failed to save workout plan: ${(err as { message?: string })?.message || 'Unknown error'}`)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner size={32} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-7">
      <button
        onClick={() => navigate('/trainer/plans')}
        className="flex w-fit items-center gap-2 text-xs font-semibold text-[#1787c4]"
      >
        ← Back to plans
      </button>

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[.14em] text-[#1787c4]">Program builder</p>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-[#0f2a3a]">
            {isEdit ? 'Edit plan' : 'New workout plan'}
          </h1>
          <p className="mt-2 text-sm text-[#64748b]">Build a training program with days and exercises.</p>
        </div>
      </div>

      <section className="card p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Plan details</h2>
            <p className="mt-1 text-xs text-[#64748b]">Basic information about your program</p>
          </div>
        </div>
        <div className="mt-6 space-y-4">
          <div>
            <label className="label">Plan title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Push/Pull/Legs, Upper/Lower, Full Body..."
              className="input"
            />
          </div>
          <div>
            <label className="label">Description (optional)</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description of this program..."
              rows={2}
              className="input resize-none"
            />
          </div>
          {!isEdit && (
            <>
              <div>
                <label className="label">Assign to client (optional)</label>
                <select
                  value={selectedClient || ''}
                  onChange={(e) => setSelectedClient(e.target.value)}
                  className="w-full rounded-xl border border-[#d9e9f2] bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#68d6e8]"
                >
                  <option value="">Save as template (assign later)</option>
                  {clients.map((clientLink) => (
                    <option key={clientLink.client.id} value={clientLink.client.id}>
                      {clientLink.client.full_name}
                    </option>
                  ))}
                </select>
                {clients.length === 0 && (
                  <p className="mt-2 text-xs text-[#64748b]">No clients yet, so this plan will be saved as a template. Invite a client from Clients, then assign it from their page.</p>
                )}
              </div>
              {selectedClient && (
                <>
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      id="scheduleSessions"
                      checked={scheduleSessions}
                      onChange={(e) => setScheduleSessions(e.target.checked)}
                      className="w-5 h-5 rounded"
                    />
                    <label htmlFor="scheduleSessions" className="text-sm text-[#1e293b] flex items-center gap-2">
                      <Calendar size={16} />
                      Schedule sessions automatically (recommended)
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
                      <p className="mt-2 text-xs text-[#64748b]">Day 1 is scheduled on this date and the other days follow. Your client sees each session on their Today and Workouts pages.</p>
                    </div>
                  )}
                  {!scheduleSessions && (
                    <p className="text-xs text-[#f3263a]">Without scheduling, your client won't see any workouts in their app.</p>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </section>

      <ProgrammeSection
        enabled={isProgramme}
        setEnabled={setIsProgramme}
        weeks={weeks}
        setWeeks={setWeeks}
        startingPoint={startingPoint}
        setStartingPoint={setStartingPoint}
        phases={phases}
        setPhases={setPhases}
        milestones={milestones}
        setMilestones={setMilestones}
        goalRow={goalRow}
        goalMetrics={goalMetrics}
        hasClient={!!goalClient}
        exerciseNames={[...new Set(days.flatMap((d) => d.exercises.map((e) => e.name)))]}
      />
      <section>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Training days</h2>
            <p className="mt-1 text-xs text-[#64748b]">{isProgramme ? `One programme week. It repeats for all ${weeks} weeks.` : 'Add exercises to each day'}</p>
          </div>
        </div>
        <div className="space-y-4">
          {days.map((day, dayIndex) => (
            <div key={dayIndex} className="card overflow-hidden">
              {/* Day header */}
              <div className="flex items-center gap-3 p-4 bg-[#eef7fc]">
                <button
                  onClick={() => setExpandedDay(expandedDay === dayIndex ? null : dayIndex)}
                  className="btn-ghost p-1"
                >
                  {expandedDay === dayIndex ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </button>
                <input
                  type="text"
                  value={day.title}
                  onChange={(e) => {
                    const updated = [...days]
                    updated[dayIndex].title = e.target.value
                    setDays(updated)
                  }}
                  className="flex-1 bg-transparent font-semibold text-[#0f2a3a] outline-none"
                  placeholder="Day title"
                />
                {isProgramme && (
                  <select
                    aria-label="Day of the week"
                    value={day.week_day ?? Math.min(dayIndex, 6)}
                    onChange={(e) => {
                      const updated = [...days]
                      updated[dayIndex].week_day = Number(e.target.value)
                      setDays(updated)
                    }}
                    className="rounded-lg border border-[#d9e9f2] bg-white px-2 py-1 text-xs"
                  >
                    {Array.from({ length: 7 }, (_, o) => (
                      <option key={o} value={o}>{programmeStart ? WEEKDAYS[addDays(parseLocalDate(programmeStart), o).getDay()] : `Day ${o + 1} of week`}</option>
                    ))}
                  </select>
                )}
                <span className="badge badge-lime">{day.exercises.length} exercises</span>
                <button
                  onClick={() => removeDay(dayIndex)}
                  className="btn-ghost p-1.5"
                >
                  <Trash2 size={16} className="text-[#f3263a]" />
                </button>
              </div>

              {/* Day exercises */}
              {expandedDay === dayIndex && (
                <div className="p-4 space-y-3">
                  {day.exercises.map((ex, exIndex) => (
                    <div key={exIndex} className="border border-[#e3eff6] rounded-xl p-3 space-y-3">
                      <div className="flex items-center gap-2">
                        <Dumbbell size={16} className="text-[#64748b]" />
                        <input
                          type="text"
                          value={ex.name}
                          onChange={(e) => updateExercise(dayIndex, exIndex, 'name', e.target.value)}
                          className="flex-1 bg-transparent font-medium text-[#1e293b] outline-none"
                          placeholder="Exercise name"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const updated = [...days]
                            const e = updated[dayIndex].exercises[exIndex]
                            if (isCardio(e)) {
                              e.target_distance_km = null
                              e.target_duration_min = null
                              e.target_sets = 3
                              e.target_reps = 10
                            } else {
                              e.target_distance_km = 5
                              e.target_duration_min = 30
                              e.target_sets = 1
                              e.target_reps = 0
                              e.target_weight = 0
                            }
                            setDays(updated)
                          }}
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${isCardio(ex) ? 'bg-[#e0f3fc] text-[#1787c4]' : 'bg-[#f1f5f9] text-[#64748b]'}`}
                          title="Switch between strength (sets, reps, weight) and cardio (distance, time)"
                        >
                          {isCardio(ex) ? 'Cardio' : 'Strength'}
                        </button>
                        <button
                          onClick={() => removeExercise(dayIndex, exIndex)}
                          className="btn-ghost p-1"
                        >
                          <Trash2 size={14} className="text-[#f3263a]" />
                        </button>
                      </div>
                      {isCardio(ex) ? (
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="text-xs text-[#64748b]">Distance (km)</label>
                          <input type="number" step="0.1" value={ex.target_distance_km ?? ''} onChange={(e) => updateExercise(dayIndex, exIndex, 'target_distance_km', e.target.value === '' ? null : parseFloat(e.target.value))} className="input py-1.5 text-sm" />
                        </div>
                        <div>
                          <label className="text-xs text-[#64748b]">Time (min)</label>
                          <input type="number" value={ex.target_duration_min ?? ''} onChange={(e) => updateExercise(dayIndex, exIndex, 'target_duration_min', e.target.value === '' ? null : parseFloat(e.target.value))} className="input py-1.5 text-sm" />
                        </div>
                        <div>
                          <label className="text-xs text-[#64748b]">Pace</label>
                          <p className="py-2 text-sm text-[#475569]">{ex.target_distance_km && ex.target_duration_min ? `${(ex.target_duration_min / ex.target_distance_km).toFixed(1)} min/km` : '—'}</p>
                        </div>
                      </div>
                      ) : (
                      <div className="grid grid-cols-4 gap-2">
                        <div>
                          <label className="text-xs text-[#64748b]">Sets</label>
                          <input
                            type="number"
                            value={ex.target_sets}
                            onChange={(e) => updateExercise(dayIndex, exIndex, 'target_sets', parseInt(e.target.value) || 0)}
                            className="input py-1.5 text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-[#64748b]">Reps</label>
                          <input
                            type="number"
                            value={ex.target_reps}
                            onChange={(e) => updateExercise(dayIndex, exIndex, 'target_reps', parseInt(e.target.value) || 0)}
                            className="input py-1.5 text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-[#64748b]">Weight</label>
                          <input
                            type="number"
                            step="0.5"
                            value={ex.target_weight}
                            onChange={(e) => updateExercise(dayIndex, exIndex, 'target_weight', parseFloat(e.target.value) || 0)}
                            className="input py-1.5 text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-[#64748b]">Rest (s)</label>
                          <input
                            type="number"
                            value={ex.rest_seconds}
                            onChange={(e) => updateExercise(dayIndex, exIndex, 'rest_seconds', parseInt(e.target.value) || 0)}
                            className="input py-1.5 text-sm"
                          />
                        </div>
                      </div>
                      )}
                    </div>
                  ))}

                  <button
                    onClick={() => setShowExercisePicker(dayIndex)}
                    className="w-full border-2 border-dashed border-[#d9e9f2] rounded-xl py-3 text-sm text-[#64748b] hover:border-[#68d6e8] hover:text-[#075a38] transition-all flex items-center justify-center gap-2"
                  >
                    <Plus size={16} />
                    Add exercise
                  </button>
                </div>
              )}
            </div>
          ))}

          <button
            onClick={addDay}
            className="w-full border-2 border-dashed border-[#d9e9f2] rounded-xl py-4 text-sm text-[#64748b] hover:border-[#68d6e8] hover:text-[#075a38] transition-all flex items-center justify-center gap-2"
          >
            <Plus size={18} />
            Add day
          </button>
        </div>
      </section>

      <div className="flex gap-3">
        <button
          onClick={handleSave}
          disabled={saving || !title.trim()}
          className="btn-primary flex-1"
        >
          {saving ? 'Saving...' : isEdit ? 'Update plan' : 'Save plan'}
        </button>
      </div>

      {/* Exercise Picker Modal */}
      {showExercisePicker !== null && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-6 z-50">
          <div className="card p-6 max-w-lg w-full">
            <div className="mb-6 flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Add exercise</h2>
              <button onClick={() => setShowExercisePicker(null)} aria-label="Close" className="btn-ghost p-1.5">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-3">
              <p className="text-sm text-[#64748b]">Pick from common exercises or type your own:</p>
              <div className="flex flex-wrap gap-2">
                {EXERCISE_SUGGESTIONS.map((name) => (
                  <button
                    key={name}
                    onClick={() => showExercisePicker !== null && addExercise(showExercisePicker, name)}
                    className="badge bg-[#eef7fc] text-[#1e293b] hover:bg-[#d6f0e3] hover:text-[#075a38] transition-all cursor-pointer"
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div className="border-t border-[#dceaf2] pt-3">
                <label className="label">Custom exercise</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    id="custom-exercise"
                    placeholder="Exercise name"
                    className="input"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && showExercisePicker !== null) {
                        const input = e.target as HTMLInputElement
                        if (input.value.trim()) {
                          addExercise(showExercisePicker, input.value.trim())
                          input.value = ''
                        }
                      }
                    }}
                  />
                  <button
                    onClick={() => {
                      const input = document.getElementById('custom-exercise') as HTMLInputElement
                      if (input?.value.trim() && showExercisePicker !== null) {
                        addExercise(showExercisePicker, input.value.trim())
                        input.value = ''
                      }
                    }}
                    className="btn-primary px-4"
                  >
                    <Plus size={18} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

type ProgrammeProps = {
  enabled: boolean
  setEnabled: (v: boolean) => void
  weeks: number
  setWeeks: (v: number) => void
  startingPoint: string
  setStartingPoint: (v: string) => void
  phases: Phase[]
  setPhases: (v: Phase[]) => void
  milestones: Milestone[]
  setMilestones: (v: Milestone[]) => void
  goalRow: any
  goalMetrics: MetricDef[]
  hasClient: boolean
  exerciseNames: string[]
}

function ProgrammeSection(p: ProgrammeProps) {
  const num = (v: string) => (v === '' ? 0 : parseInt(v) || 0)
  const setPhase = (i: number, patch: Partial<Phase>) => p.setPhases(p.phases.map((ph, j) => (j === i ? { ...ph, ...patch } : ph)))
  const setMilestone = (i: number, patch: Partial<Milestone>) => p.setMilestones(p.milestones.map((m, j) => (j === i ? { ...m, ...patch } : m)))
  const changeMeasure = (i: number, measure: MilestoneMeasure) => {
    const def = measure === 'goal_metric' ? p.goalMetrics[0] : undefined
    setMilestone(i, {
      measure,
      unit: def?.unit ?? MEASURE_UNIT[measure] ?? '',
      metric_key: def?.key ?? null,
      lower_is_better: def?.lowerIsBetter ?? false,
    })
  }
  return (
    <section className="card p-6">
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={p.enabled} onChange={(e) => p.setEnabled(e.target.checked)} className="mt-1 h-5 w-5 rounded" />
        <span>
          <span className="flex items-center gap-2 font-display text-xl font-semibold text-[#0f2a3a]"><Flag size={18} className="text-[#1787c4]" />Goal programme</span>
          <span className="mt-1 block text-xs text-[#64748b]">A time-bound plan towards the client's goal, with phases and milestones to track progress against.</span>
        </span>
      </label>
      {p.enabled && (
        <div className="mt-6 space-y-5">
          <div className="rounded-xl bg-[#eef7fc] p-3 text-sm">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#1787c4]">Client goal</p>
            <p className="font-semibold text-[#0f2a3a]">
              {p.goalRow ? p.goalRow.goal : p.hasClient ? 'This client has no goal yet. Ask them to set one in My goals.' : 'Linked when you assign the programme to a client.'}
            </p>
            {p.goalRow?.target_date && <p className="text-xs text-[#64748b]">Target date {p.goalRow.target_date}</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
            <div>
              <label className="label">Length (weeks)</label>
              <input type="number" min={1} max={52} value={p.weeks || ''} onChange={(e) => p.setWeeks(num(e.target.value))} className="input" />
            </div>
            <div>
              <label className="label">Starting point</label>
              <textarea value={p.startingPoint} onChange={(e) => p.setStartingPoint(e.target.value)} rows={2} placeholder="e.g. Runs 5 km comfortably, 15 km a week, longest run 8 km" className="input resize-none" />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="label mb-0">Phases</p>
              <button type="button" onClick={() => p.setPhases(suggestedPhases(p.weeks || 1))} className="text-xs font-semibold text-[#1787c4]">Suggest phases</button>
            </div>
            <div className="space-y-2">
              {p.phases.map((ph, i) => (
                <div key={i} className="grid grid-cols-[1fr_3.5rem_3.5rem_auto] items-center gap-2">
                  <input value={ph.name} onChange={(e) => setPhase(i, { name: e.target.value })} placeholder="Phase name" className="input py-1.5 text-sm" />
                  <input type="number" aria-label="From week" value={ph.from || ''} onChange={(e) => setPhase(i, { from: num(e.target.value) })} className="input px-2 py-1.5 text-sm" />
                  <input type="number" aria-label="To week" value={ph.to || ''} onChange={(e) => setPhase(i, { to: num(e.target.value) })} className="input px-2 py-1.5 text-sm" />
                  <button type="button" onClick={() => p.setPhases(p.phases.filter((_, j) => j !== i))} className="btn-ghost p-1.5" aria-label="Remove phase"><Trash2 size={14} className="text-[#f3263a]" /></button>
                </div>
              ))}
              {p.phases.length > 0 && <p className="text-[11px] text-[#94a3b8]">Name · from week · to week</p>}
              <button type="button" onClick={() => { const last = p.phases[p.phases.length - 1]; const from = last ? last.to + 1 : 1; p.setPhases([...p.phases, { name: '', from, to: Math.min(p.weeks, from + 3) }]) }} className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#d9e9f2] py-2 text-xs text-[#64748b] hover:border-[#68d6e8]">
                <Plus size={14} />Add phase
              </button>
            </div>
          </div>

          <div>
            <p className="label">Milestones</p>
            <div className="space-y-3">
              {p.milestones.map((m, i) => (
                <div key={m.id || i} className="space-y-2 rounded-xl border border-[#e3eff6] p-3">
                  <div className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-2">
                    <input type="number" aria-label="Week" value={m.week || ''} onChange={(e) => setMilestone(i, { week: num(e.target.value) })} placeholder="Week" className="input px-2 py-1.5 text-sm" />
                    <input value={m.title} onChange={(e) => setMilestone(i, { title: e.target.value })} placeholder="e.g. Complete a 15 km long run" className="input py-1.5 text-sm" />
                    <button type="button" onClick={() => p.setMilestones(p.milestones.filter((_, j) => j !== i))} className="btn-ghost p-1.5" aria-label="Remove milestone"><Trash2 size={14} className="text-[#f3263a]" /></button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <select value={m.measure} onChange={(e) => changeMeasure(i, e.target.value as MilestoneMeasure)} className="input py-1.5 text-sm">
                      {(Object.keys(MEASURE_LABEL) as MilestoneMeasure[]).filter((k) => k !== 'goal_metric' || p.goalMetrics.length).map((k) => <option key={k} value={k}>{MEASURE_LABEL[k]}</option>)}
                    </select>
                    {['distance', 'weight', 'duration'].includes(m.measure) ? (
                      <input list="programme-exercises" value={m.exercise || ''} onChange={(e) => setMilestone(i, { exercise: e.target.value })} placeholder="Exercise (any if blank)" className="input py-1.5 text-sm" />
                    ) : m.measure === 'goal_metric' ? (
                      <select value={m.metric_key || ''} onChange={(e) => { const def = p.goalMetrics.find((d) => d.key === e.target.value); setMilestone(i, { metric_key: e.target.value, unit: def?.unit || '', lower_is_better: def?.lowerIsBetter ?? false }) }} className="input py-1.5 text-sm">
                        {p.goalMetrics.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
                      </select>
                    ) : <span />}
                    <input type="number" step="any" value={m.target ?? ''} onChange={(e) => setMilestone(i, { target: e.target.value === '' ? null : parseFloat(e.target.value) })} placeholder="Planned result" className="input py-1.5 text-sm" />
                    <input value={m.unit || ''} onChange={(e) => setMilestone(i, { unit: e.target.value })} placeholder="Unit" className="input py-1.5 text-sm" />
                  </div>
                  {(m.measure === 'duration' || m.measure === 'goal_metric' || m.measure === 'manual') && (
                    <label className="flex items-center gap-2 text-xs text-[#475569]">
                      <input type="checkbox" checked={!!m.lower_is_better} onChange={(e) => setMilestone(i, { lower_is_better: e.target.checked })} />Lower is better (e.g. a faster time or lower weight)
                    </label>
                  )}
                </div>
              ))}
              <datalist id="programme-exercises">{p.exerciseNames.map((n) => <option key={n} value={n} />)}</datalist>
              <button type="button" onClick={() => p.setMilestones([...p.milestones, { week: Math.min(p.weeks || 1, (p.milestones[p.milestones.length - 1]?.week || 0) + 4), title: '', measure: 'distance', unit: 'km', exercise: '', target: null }])} className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#d9e9f2] py-2 text-xs text-[#64748b] hover:border-[#68d6e8]">
                <Plus size={14} />Add milestone
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
