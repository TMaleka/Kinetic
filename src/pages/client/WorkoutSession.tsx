import { useEffect, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { Check, Plus, Dumbbell, Trophy, ChevronLeft, ChevronRight, Flame, CalendarCheck, MessageCircle, Share2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { Spinner } from '../../components/ui'
import { ShareModal, type ShareRequest } from '../../components/ShareModal'
import { workoutShare } from '../../lib/shareCard'
import { addActivityEvent, addDays, computeStreak, formatRelative, toLocalISO } from '../../lib/queries'
import { createNotification } from '../../lib/notifications'
import { exerciseHistory, fetchSessionsWithLogs, formatSet, setBeats, topSet, type SessionWithLogs } from '../../lib/progress'

type LogEntry = {
  id?: string
  exercise_name: string
  set_number: number
  reps: number | null
  weight: number | null
  distance_km?: number | null
  duration_min?: number | null
  completed: boolean
}

const hasCardio = (l: LogEntry) => l.distance_km != null || l.duration_min != null

export function WorkoutSession() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const [session, setSession] = useState<any>(null)
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(0)
  const [completed, setCompleted] = useState(false)
  const [showCompletion, setShowCompletion] = useState(false)
  const [feeling, setFeeling] = useState<number>(0)
  const [error, setError] = useState('')
  const [savedMessage, setSavedMessage] = useState('')
  const [history, setHistory] = useState<ReturnType<typeof exerciseHistory>>(new Map())
  const [allSessions, setAllSessions] = useState<SessionWithLogs[]>([])
  const [justFinished, setJustFinished] = useState(false)
  const [share, setShare] = useState<ShareRequest | null>(null)
  const [cardioNames, setCardioNames] = useState<Set<string>>(new Set())
  const [cardioTargets, setCardioTargets] = useState<Record<string, string>>({})
  const [useMockData] = useState(false) // Set to false for production

  useEffect(() => {
    if (sessionId) loadSession()
  }, [sessionId])

  const loadSession = async () => {
    if (!sessionId) return
    
    // Mock data for testing (disabled in production)
    /*
    if (useMockData) {
      setSession({
        id: sessionId,
        title: 'Upper Body Strength',
        status: 'scheduled',
        scheduled_date: new Date().toISOString(),
        feeling: 0
      })
      
      setLogs([
        {
          exercise_name: 'Bench Press',
          set_number: 1,
          reps: 12,
          weight: 60,
          completed: false
        },
        {
          exercise_name: 'Bench Press',
          set_number: 2,
          reps: 10,
          weight: 65,
          completed: false
        },
        {
          exercise_name: 'Bench Press',
          set_number: 3,
          reps: 8,
          weight: 70,
          completed: false
        },
        {
          exercise_name: 'Shoulder Press',
          set_number: 4,
          reps: 12,
          weight: 20,
          completed: false
        },
        {
          exercise_name: 'Shoulder Press',
          set_number: 5,
          reps: 10,
          weight: 22,
          completed: false
        },
        {
          exercise_name: 'Lat Pulldown',
          set_number: 6,
          reps: 12,
          weight: 40,
          completed: false
        },
        {
          exercise_name: 'Lat Pulldown',
          set_number: 7,
          reps: 10,
          weight: 45,
          completed: false
        }
      ])
      
      setLoading(false)
      return
    }
    */
    
    try {
      const { data: sessionData } = await supabase
        .from('workout_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle()

      setSession(sessionData)
      setFeeling(sessionData?.feeling || 0)
      if (sessionData?.client_id) {
        fetchSessionsWithLogs([sessionData.client_id])
          .then((all) => {
            setAllSessions(all)
            setHistory(exerciseHistory(all, sessionId, sessionData.completed_at || new Date().toISOString()))
          })
          .catch((err) => console.error('Failed to load exercise history', err))
      }

      // Load plan exercises if linked
      if (sessionData?.plan_day_id) {
        const { data: exercises } = await supabase
          .from('plan_exercises')
          .select('*')
          .eq('plan_day_id', sessionData.plan_day_id)
          .order('exercise_order', { ascending: true })

        // Initialize logs from plan exercises
        const { data: existingLogs } = await supabase
          .from('session_logs')
          .select('*')
          .eq('session_id', sessionId)
          .order('set_number', { ascending: true })

        const cardio = (exercises || []).filter((ex) => ex.target_distance_km != null || ex.target_duration_min != null)
        setCardioNames(new Set(cardio.map((ex) => ex.name)))
        setCardioTargets(Object.fromEntries(cardio.map((ex) => [ex.name, [ex.target_distance_km && `${ex.target_distance_km} km`, ex.target_duration_min && `${ex.target_duration_min} min`].filter(Boolean).join(' in ')])))
        if (existingLogs && existingLogs.length > 0) {
          setLogs(existingLogs)
        } else if (exercises && exercises.length > 0) {
          const initialLogs: LogEntry[] = []
          let setNum = 1
          for (const ex of exercises) {
            for (let s = 0; s < ex.target_sets; s++) {
              initialLogs.push({
                exercise_name: ex.name,
                set_number: setNum++,
                reps: cardio.includes(ex) ? null : ex.target_reps,
                weight: cardio.includes(ex) ? null : ex.target_weight || null,
                ...(cardio.includes(ex) ? { distance_km: ex.target_distance_km ?? null, duration_min: ex.target_duration_min ?? null } : {}),
                completed: false,
              })
            }
          }
          setLogs(initialLogs)
        }
      }

      if (sessionData?.status === 'completed') {
        setCompleted(true)
      }
    } catch (err) {
      console.error(err)
      setError('Failed to load workout session. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // Group logs by exercise
  const exerciseGroups: { name: string; logs: LogEntry[] }[] = []
  logs.forEach((log) => {
    let group = exerciseGroups.find((g) => g.name === log.exercise_name)
    if (!group) {
      group = { name: log.exercise_name, logs: [] }
      exerciseGroups.push(group)
    }
    group.logs.push(log)
  })

  const currentExercise = exerciseGroups[currentExerciseIndex]
  const currentLogs = currentExercise?.logs || []

  const personalBests = exerciseGroups.flatMap((g) => {
    const prev = history.get(g.name.trim().toLowerCase())
    const top = topSet(g.logs.filter((l) => l.completed))
    return prev && top && setBeats(top, prev.best) ? [{ name: g.name, set: top }] : []
  })
  const currentIsCardio = !!currentExercise && (cardioNames.has(currentExercise.name) || currentLogs.some(hasCardio))
  const currentHistory = currentExercise && !currentIsCardio ? history.get(currentExercise.name.trim().toLowerCase()) : undefined
  const currentTop = topSet(currentLogs.filter((l) => l.completed))
  const currentIsPB = !!(currentHistory && currentTop && setBeats(currentTop, currentHistory.best))
  const pbRowIndex = currentIsPB
    ? currentLogs.findIndex((l) => l.completed && (Number(l.weight) || 0) === currentTop!.weight && (l.reps ?? 0) === currentTop!.reps)
    : -1

  const updateLog = (setIndex: number, field: keyof LogEntry, value: any) => {
    const logIndex = logs.findIndex(l => 
      l.exercise_name === currentExercise.name && 
      l.set_number === currentLogs[setIndex].set_number
    )
    if (logIndex === -1) return
    
    const updated = [...logs]
    ;(updated[logIndex] as any)[field] = value
    setLogs(updated)
  }

  const toggleComplete = (setIndex: number) => {
    const logIndex = logs.findIndex(l => 
      l.exercise_name === currentExercise.name && 
      l.set_number === currentLogs[setIndex].set_number
    )
    if (logIndex === -1) return
    
    const updated = [...logs]
    updated[logIndex].completed = !updated[logIndex].completed
    setLogs(updated)
  }

  const addSet = () => {
    const exerciseLogs = logs.filter((l) => l.exercise_name === currentExercise.name)
    const maxSet = Math.max(...exerciseLogs.map((l) => l.set_number), 0)
    setLogs([
      ...logs,
      {
        exercise_name: currentExercise.name,
        set_number: maxSet + 1,
        reps: exerciseLogs[0]?.reps ?? (currentIsCardio ? null : 10),
        weight: exerciseLogs[0]?.weight ?? null,
        ...(currentIsCardio ? { distance_km: exerciseLogs[0]?.distance_km ?? null, duration_min: exerciseLogs[0]?.duration_min ?? null } : {}),
        completed: false,
      },
    ])
  }

  const persistLogs = async () => {
    const { error: deleteError } = await supabase.from('session_logs').delete().eq('session_id', sessionId)
    if (deleteError) throw deleteError
    if (logs.length > 0) {
      const cardio = logs.some(hasCardio)
      const { error: insertError } = await supabase.from('session_logs').insert(
        logs.map((l) => ({
          ...(cardio ? { distance_km: l.distance_km ?? null, duration_min: l.duration_min ?? null } : {}),
          session_id: sessionId,
          exercise_name: l.exercise_name,
          set_number: l.set_number,
          reps: l.reps,
          weight: l.weight,
          completed: l.completed,
        })),
      )
      if (insertError) throw insertError
    }
  }

  const handleSave = async () => {
    if (!sessionId || !profile) return
    setSaving(true)
    try {
      await persistLogs()
      const { error: updateError } = await supabase
        .from('workout_sessions')
        .update({ status: 'in_progress' })
        .eq('id', sessionId)
      if (updateError) throw updateError
      setSavedMessage('Progress saved')
      setTimeout(() => setSavedMessage(''), 2500)
    } catch (err: any) {
      console.error(err)
      alert(`Failed to save progress: ${err?.message || 'Unknown error'}`)
    } finally {
      setSaving(false)
    }
  }

  const handleOpenCompletion = () => {
    const remaining = logs.filter((l) => !l.completed).length
    if (remaining > 0 && !confirm(`${remaining} set${remaining === 1 ? '' : 's'} not ticked off yet. Finish the workout anyway?`)) return
    setShowCompletion(true)
  }

  const handleComplete = async () => {
    if (!sessionId || !profile) return
    setSaving(true)
    try {
      await persistLogs()
      const { error: updateError } = await supabase
        .from('workout_sessions')
        .update({
          feeling: feeling || null,
          status: 'completed',
          completed_at: new Date().toISOString(),
        })
        .eq('id', sessionId)
      if (updateError) throw updateError
      await addActivityEvent(profile.id, session?.trainer_id || null, 'workout_completed', `Completed: ${session?.title}`)
      if (session?.trainer_id) {
        await createNotification(
          session.trainer_id,
          'workout_completed',
          'Workout completed',
          `${profile.full_name} completed "${session.title}".${
            personalBests.length
              ? ` New personal best${personalBests.length === 1 ? '' : 's'}: ${personalBests.map((pb) => `${pb.name} ${formatSet(pb.set)}`).join(', ')}.`
              : ''
          }`,
          { session_id: sessionId, client_id: profile.id },
        )
      }
      setCompleted(true)
      setJustFinished(true)
      setShowCompletion(false)
    } catch (err: any) {
      console.error(err)
      alert(`Failed to complete workout: ${err?.message || 'Unknown error'}`)
    } finally {
      setSaving(false)
    }
  }

  const completionModal = showCompletion && (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-6 z-50">
      <div className="card p-6 max-w-sm w-full">
        <div className="grid size-16 place-items-center rounded-full bg-[#d6f0e3] text-[#075a38] mx-auto mb-4">
          <Trophy size={32} />
        </div>
        <h2 className="font-display text-xl font-semibold text-[#0f2a3a] text-center mb-2">Finish workout</h2>
        <p className="text-sm text-[#64748b] text-center mb-6">
          {logs.filter(l => l.completed).length} of {logs.length} sets completed
        </p>

        <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8] mb-3">How did it feel?</p>
        <div className="flex gap-2 mb-6">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              onClick={() => setFeeling(n)}
              aria-label={`${n} star${n === 1 ? '' : 's'}`}
              className={`flex-1 py-3 text-2xl ${feeling >= n ? 'text-[#1787c4]' : 'text-[#cbd5e1]'}`}
            >
              ★
            </button>
          ))}
        </div>

        <div className="flex gap-3">
          <button onClick={() => setShowCompletion(false)} disabled={saving} className="btn-secondary flex-1">
            Cancel
          </button>
          <button onClick={handleComplete} disabled={saving} className="btn-primary flex-1">
            {saving ? 'Completing...' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  )

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Spinner size={40} />
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <p className="text-sm text-[#f3263a] bg-[#fde3e6] rounded-lg px-4 py-3 mb-4">{error}</p>
          <button onClick={loadSession} className="btn-primary">Retry</button>
        </div>
      </div>
    )
  }

  if (completed) {
    const doneSets = logs.filter((l) => l.completed)
    const volume = doneSets.reduce((sum, l) => sum + (Number(l.weight) || 0) * (l.reps ?? 0), 0)
    const withThis = allSessions.map((s) => (s.id === sessionId ? { ...s, status: 'completed' } : s))
    const monday = new Date()
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
    const weekStart = toLocalISO(monday)
    const weekEnd = toLocalISO(addDays(monday, 6))
    const thisWeek = withThis.filter((s) => s.scheduled_date >= weekStart && s.scheduled_date <= weekEnd)
    const weekDone = thisWeek.filter((s) => s.status === 'completed').length
    const streak = computeStreak(withThis)
    const stats = [
      { icon: Check, label: 'Sets done', value: String(doneSets.length) },
      ...(volume > 0 ? [{ icon: Dumbbell, label: 'Total lifted', value: `${Math.round(volume).toLocaleString('en-ZA')} kg` }] : []),
      ...(thisWeek.length > 0 ? [{ icon: CalendarCheck, label: 'This week', value: `${weekDone} of ${thisWeek.length}` }] : []),
      ...(streak > 1 ? [{ icon: Flame, label: 'Day streak', value: String(streak) }] : []),
    ]
    return (
      <div className="relative flex flex-col items-center justify-center overflow-hidden px-6 py-16">
        {justFinished && <Confetti />}
        <div className="relative w-full max-w-sm text-center">
          <div className={`grid size-20 place-items-center rounded-full bg-[#d6f0e3] text-[#075a38] mx-auto mb-6 ${justFinished ? 'motion-safe:animate-pop' : ''}`}>
            <Trophy size={40} />
          </div>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-[#0f2a3a] mb-2">
            {justFinished ? 'Workout complete!' : session?.title || 'Workout complete'}
          </h1>
          <p className="text-sm font-semibold text-[#1787c4] mb-6">
            {justFinished ? 'Every workout moves you forward.' : 'Completed'}
          </p>
          <div className="mb-6 grid grid-cols-2 gap-3">
            {stats.map(({ icon: Icon, label, value }) => (
              <div key={label} className="rounded-2xl bg-[#eef7fc] p-4 text-left">
                <Icon className="size-4 text-[#1787c4]" />
                <p className="mt-2 font-display text-2xl font-semibold text-[#0f2a3a]">{value}</p>
                <p className="text-xs text-[#64748b]">{label}</p>
              </div>
            ))}
          </div>
          {personalBests.length > 0 && (
            <div className="mb-6 rounded-2xl border border-[#f9c6cc] bg-[#fff5f6] p-4 text-left">
              <p className="text-xs font-semibold uppercase tracking-[.12em] text-[#f3263a]">
                {personalBests.length} new personal best{personalBests.length === 1 ? '' : 's'}
              </p>
              <ul className="mt-2 space-y-1">
                {personalBests.map((pb) => (
                  <li key={pb.name} className="flex justify-between gap-3 text-sm text-[#0f2a3a]">
                    <span className="font-semibold">{pb.name}</span>
                    <span>{formatSet(pb.set)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {session?.trainer_feedback ? (
            <div className="mb-6 rounded-2xl border border-[#cfe7f5] bg-white p-4 text-left">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.12em] text-[#1787c4]">
                <MessageCircle className="size-3.5" />Trainer feedback
              </p>
              <p className="mt-2 whitespace-pre-line text-sm text-[#0f2a3a]">{session.trainer_feedback}</p>
              {session.feedback_at && <p className="mt-2 text-xs text-[#94a3b8]">{formatRelative(session.feedback_at)}</p>}
            </div>
          ) : justFinished && session?.trainer_id ? (
            <p className="mb-6 text-xs text-[#64748b]">Your trainer has been told you finished. Their feedback will show here.</p>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() =>
                setShare(
                  workoutShare({
                    title: session?.title || 'Workout',
                    when: session?.completed_at || Date.now(),
                    sets: doneSets.length,
                    volume: Math.round(volume),
                    streak,
                    prs: personalBests.length,
                  }),
                )
              }
              className="btn-secondary py-3"
            >
              <Share2 className="size-4" />Share workout
            </button>
            <Link to="/app" className="btn-primary py-3">
              Done
            </Link>
          </div>
          <ShareModal request={share} onClose={() => setShare(null)} />
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 px-6 py-20">
        <p className="text-sm text-[#64748b]">Workout not found</p>
        <Link to="/app/workouts" className="btn-primary">Back to workouts</Link>
      </div>
    )
  }

  if (!currentExercise) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 px-6 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-[#0f2a3a]">{session.title}</h1>
        <p className="text-sm text-[#64748b]">Your trainer hasn't added exercises to this workout.</p>
        <div className="flex gap-3">
          <Link to="/app/workouts" className="btn-secondary">Back to workouts</Link>
          <button onClick={() => setShowCompletion(true)} className="btn-primary">Mark as done</button>
        </div>
        {completionModal}
      </div>
    )
  }

  const completedInExercise = currentLogs.filter(l => l.completed).length
  const totalInExercise = currentLogs.length
  const isLastExercise = currentExerciseIndex === exerciseGroups.length - 1

  return (
    <div className="flex flex-col gap-7">
      <button
        onClick={() => navigate('/app/workouts')}
        className="flex w-fit items-center gap-2 text-xs font-semibold text-[#1787c4]"
      >
        ← Back to workouts
      </button>

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[.14em] text-[#1787c4]">
            Exercise {currentExerciseIndex + 1} of {exerciseGroups.length}
          </p>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-[#0f2a3a]">{currentExercise.name}</h1>
        </div>
        <div className="flex items-center gap-2 text-sm text-[#64748b]">
          <Dumbbell className="size-4" />
          {totalInExercise} {currentIsCardio ? (totalInExercise === 1 ? 'effort' : 'efforts') : 'sets'}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 text-sm">
        {currentIsCardio ? (
          <p className="text-xs text-[#64748b]">
            {currentExercise && cardioTargets[currentExercise.name] ? `Target: ${cardioTargets[currentExercise.name]}. ` : ''}
            Log the distance and time you actually did.
          </p>
        ) : currentHistory ? (
          <>
            <div className="rounded-xl bg-[#eef7fc] px-4 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#1787c4]">Last time</p>
              <p className="mt-1 font-semibold text-[#0f2a3a]">
                {currentHistory.last.map((l) => formatSet(l)).join(' · ')}
              </p>
            </div>
            <div className="rounded-xl bg-[#f7fbfd] border border-[#dceaf2] px-4 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#64748b]">Your best</p>
              <p className="mt-1 font-semibold text-[#0f2a3a]">{formatSet(currentHistory.best)}</p>
            </div>
          </>
        ) : (
          <p className="text-xs text-[#64748b]">First time logging this exercise. Today sets your starting point.</p>
        )}
      </div>

      <section className="card p-6">
        <div className="flex items-center justify-between border-b border-[#dceaf2] pb-3">
          <span className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8] w-12">Set</span>
          <span className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8] flex-1">{currentIsCardio ? 'Distance' : 'Reps'}</span>
          <span className={`text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8] ${currentIsCardio ? 'w-24 text-right' : 'w-20'}`}>{currentIsCardio ? 'Time' : 'Weight'}</span>
          <span className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8] w-12 text-right">Done</span>
        </div>
        
        {currentLogs.map((log, idx) => (
          <div 
            key={log.set_number} 
            className={`flex items-center py-4 border-b border-[#dceaf2] ${
              idx === currentLogs.length - 1 ? 'bg-[#eef7fc]' : ''
            }`}
          >
            <span className="w-12 text-lg font-semibold text-[#0f2a3a]">{log.set_number}</span>
            {currentIsCardio ? (
              <>
                <div className="flex flex-1 items-baseline gap-1">
                  <input
                    type="number"
                    step="0.1"
                    aria-label="Distance in km"
                    value={log.distance_km ?? ''}
                    onChange={(e) => updateLog(idx, 'distance_km', e.target.value ? parseFloat(e.target.value) : null)}
                    className="w-16 min-w-0 bg-transparent text-lg font-semibold text-[#0f2a3a] outline-none"
                    placeholder="-"
                  />
                  <span className="text-[10px] text-[#64748b]">km</span>
                </div>
                <div className="flex w-24 items-baseline justify-end gap-1">
                  <input
                    type="number"
                    aria-label="Time in minutes"
                    value={log.duration_min ?? ''}
                    onChange={(e) => updateLog(idx, 'duration_min', e.target.value ? parseFloat(e.target.value) : null)}
                    className="w-14 min-w-0 bg-transparent text-right text-lg font-semibold text-[#0f2a3a] outline-none"
                    placeholder="-"
                  />
                  <span className="text-[10px] text-[#64748b]">min</span>
                </div>
              </>
            ) : (
            <>
            <div className="flex-1 flex items-center gap-2">
              <input
                type="number"
                value={log.reps ?? ''}
                onChange={(e) => updateLog(idx, 'reps', e.target.value ? parseInt(e.target.value) : null)}
                className="w-full min-w-0 bg-transparent text-lg font-semibold text-[#0f2a3a] outline-none"
                placeholder="-"
              />
              {idx === pbRowIndex && (
                <span className="shrink-0 rounded-full bg-[#f3263a] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                  New PB
                </span>
              )}
            </div>
            <div className="w-20">
              <input
                type="number"
                step="0.5"
                value={log.weight ?? ''}
                onChange={(e) => updateLog(idx, 'weight', e.target.value ? parseFloat(e.target.value) : null)}
                className="w-full bg-transparent text-lg font-semibold text-[#0f2a3a] outline-none text-right"
                placeholder="-"
              />
              <span className="text-[10px] text-[#64748b] ml-1">kg</span>
            </div>
            </>
            )}
            <div className="w-12 text-right">
              <button
                onClick={() => toggleComplete(idx)}
                className={`grid size-10 place-items-center ${
                  log.completed ? 'bg-[#075a38] text-white' : 'bg-[#f1f5f9] text-[#64748b]'
                }`}
              >
                {log.completed && <Check size={20} />}
              </button>
            </div>
          </div>
        ))}
        
        <button
          onClick={addSet}
          className="w-full py-4 text-sm text-[#64748b] hover:text-[#0f2a3a] flex items-center justify-center gap-2"
        >
          <Plus size={20} />
          Add set
        </button>
      </section>

      <p className="text-xs text-[#64748b]">
        {completedInExercise} of {totalInExercise} sets done for this exercise
        {savedMessage && <span className="ml-2 font-semibold text-[#075a38]">· {savedMessage}</span>}
      </p>

      <div className="flex flex-wrap gap-3">
        {currentExerciseIndex > 0 && (
          <button onClick={() => setCurrentExerciseIndex(i => i - 1)} className="btn-secondary flex-1">
            <ChevronLeft className="size-4" />Previous
          </button>
        )}
        <button onClick={handleSave} disabled={saving} className="btn-secondary flex-1">
          {saving ? 'Saving...' : 'Save progress'}
        </button>
        {isLastExercise ? (
          <button onClick={handleOpenCompletion} className="btn-primary flex-1">
            Complete workout
          </button>
        ) : (
          <button onClick={() => setCurrentExerciseIndex(i => i + 1)} className="btn-primary flex-1">
            Next exercise<ChevronRight className="size-4" />
          </button>
        )}
      </div>

      {completionModal}
    </div>
  )
}

const CONFETTI_COLORS = ['#28a9e8', '#f3263a', '#68d6e8', '#075a38', '#ffc53d']

function Confetti() {
  return (
    <div className="pointer-events-none absolute inset-0 motion-reduce:hidden" aria-hidden="true">
      {Array.from({ length: 36 }, (_, i) => (
        <span
          key={i}
          className="absolute top-0 block h-3 w-1.5 rounded-sm animate-confetti"
          style={{
            left: `${(i * 37) % 100}%`,
            backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            animationDelay: `${(i % 9) * 0.12}s`,
            animationDuration: `${2.2 + (i % 5) * 0.35}s`,
          }}
        />
      ))}
    </div>
  )
}
