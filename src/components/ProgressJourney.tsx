import { useEffect, useMemo, useState } from 'react'
import { Award, Medal, TrendingUp } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Spinner } from './ui'
import { formatDate } from '../lib/queries'
import {
  exerciseStats,
  fetchSessionsWithLogs,
  formatKg,
  formatSet,
  summarizeWeeks,
  weeklyConsistency,
  type ExercisePoint,
  type SessionWithLogs,
} from '../lib/progress'

type Measurement = { body_weight: number | null; logged_at: string }

function Sparkline({ points }: { points: ExercisePoint[] }) {
  const useReps = points.every((p) => p.weight === 0)
  const values = points.map((p) => (useReps ? p.reps : p.weight))
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const w = 160
  const h = 44
  const coords = values.map((v, i) => [
    values.length === 1 ? w / 2 : (i / (values.length - 1)) * w,
    h - 4 - ((v - min) / range) * (h - 8),
  ])
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-11 w-full" preserveAspectRatio="none" aria-hidden>
      <polyline
        points={coords.map((c) => c.join(',')).join(' ')}
        fill="none"
        stroke="#28A9E8"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {coords.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === coords.length - 1 ? 3.5 : 2} fill={i === coords.length - 1 ? '#F3263A' : '#28A9E8'} />
      ))}
    </svg>
  )
}

function change(start: number, now: number, unit: string, lowerIsBetter = false) {
  const diff = now - start
  if (Math.abs(diff) < 0.05) return { text: 'No change', tone: 'text-[#64748b]' }
  const good = lowerIsBetter ? diff < 0 : diff > 0
  return {
    text: `${diff > 0 ? '+' : '−'}${formatKg(Math.abs(diff))}${unit}`,
    tone: good ? 'text-[#075a38]' : 'text-[#f3263a]',
  }
}

export function ProgressJourney({ clientId, viewer, refreshKey = 0 }: { clientId: string; viewer: 'client' | 'trainer'; refreshKey?: number }) {
  const [sessions, setSessions] = useState<SessionWithLogs[]>([])
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.all([
      fetchSessionsWithLogs([clientId]),
      supabase
        .from('measurements')
        .select('body_weight, logged_at')
        .eq('client_id', clientId)
        .not('body_weight', 'is', null)
        .order('logged_at', { ascending: true })
        .order('created_at', { ascending: true }),
    ])
      .then(([s, m]) => {
        if (cancelled) return
        setSessions(s)
        setMeasurements((m.data || []) as Measurement[])
      })
      .catch((err) => {
        console.error(err)
        if (!cancelled) setError('Could not load progress journey.')
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [clientId, refreshKey])

  const stats = useMemo(() => exerciseStats(sessions), [sessions])
  const weeks = useMemo(() => weeklyConsistency(sessions), [sessions])
  const completedCount = sessions.filter((s) => s.status === 'completed').length
  const startWeeks = summarizeWeeks(weeks.slice(0, Math.min(4, Math.floor(weeks.length / 2))))
  const nowWeeks = summarizeWeeks(weeks.slice(-Math.min(4, Math.ceil(weeks.length / 2))))
  const records = stats
    .flatMap((s) => s.records.map((r) => ({ name: s.name, ...r })))
    .sort((a, b) => b.date.localeCompare(a.date))

  const milestones = [
    completedCount >= 1 && 'First workout',
    completedCount >= 10 && '10 workouts',
    completedCount >= 25 && '25 workouts',
    completedCount >= 50 && '50 workouts',
    records.length >= 1 && 'First personal best',
    records.length >= 10 && '10 personal bests',
    weeks.filter((w) => w.due > 0 && w.done >= w.due).length >= 4 && '4 perfect weeks',
  ].filter(Boolean) as string[]

  const rows: { label: string; start: string; now: string; delta?: { text: string; tone: string } }[] = []
  if (measurements.length >= 1) {
    const first = Number(measurements[0].body_weight)
    const last = Number(measurements[measurements.length - 1].body_weight)
    rows.push({
      label: 'Body weight',
      start: `${formatKg(first)} kg`,
      now: `${formatKg(last)} kg`,
      delta: measurements.length > 1 ? { text: change(first, last, ' kg').text, tone: 'text-[#0f2a3a]' } : undefined,
    })
  }
  for (const s of stats.filter((s) => s.points.length > 1).slice(0, 4)) {
    rows.push({
      label: s.name,
      start: formatSet(s.first),
      now: formatSet(s.latest),
      delta: s.first.weight === s.latest.weight ? change(s.first.reps, s.latest.reps, ' reps') : change(s.first.weight, s.latest.weight, ' kg'),
    })
  }
  if (startWeeks && nowWeeks && weeks.length >= 2) {
    rows.push({
      label: 'Workouts per week',
      start: startWeeks.perWeek.toFixed(1).replace(/\.0$/, ''),
      now: nowWeeks.perWeek.toFixed(1).replace(/\.0$/, ''),
      delta: change(startWeeks.perWeek, nowWeeks.perWeek, ''),
    })
    rows.push({
      label: 'Consistency',
      start: `${startWeeks.percent}%`,
      now: `${nowWeeks.percent}%`,
      delta: change(startWeeks.percent, nowWeeks.percent, ' pts'),
    })
  }

  const title = viewer === 'client' ? 'My progress journey' : 'Progress journey'

  return (
    <section className="card p-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">{title}</h2>
          <p className="mt-1 text-xs text-[#64748b]">
            {viewer === 'client' ? 'Every workout moves you forward.' : 'Where they started, where they are now.'}
          </p>
        </div>
        {completedCount > 0 && (
          <p className="text-xs font-semibold text-[#1787c4]">
            {completedCount} workout{completedCount === 1 ? '' : 's'} · {records.length} personal best{records.length === 1 ? '' : 's'}
          </p>
        )}
      </div>

      {loading ? (
        <div className="grid place-items-center py-10"><Spinner /></div>
      ) : error ? (
        <p className="mt-4 text-sm text-[#f3263a]">{error}</p>
      ) : completedCount === 0 && measurements.length === 0 ? (
        <p className="mt-6 rounded-xl bg-[#f7fbfd] p-4 text-sm text-[#64748b]">
          {viewer === 'client'
            ? 'Complete your first workout to set your starting point. Every set you log shows up here.'
            : 'No completed workouts yet. Their journey starts with the first logged workout.'}
        </p>
      ) : (
        <div className="mt-6 flex flex-col gap-6">
          {weeks.length > 0 && (
            <div>
              <p className="mb-3 text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8]">Weekly consistency</p>
              <div className="flex items-end gap-2">
                {weeks.slice(-8).map((w) => {
                  const pct = w.due ? Math.round((w.done / w.due) * 100) : 0
                  return (
                    <div key={w.weekStart} className="flex flex-1 flex-col items-center gap-1" title={`Week of ${formatDate(w.weekStart)}: ${w.done} of ${w.due}`}>
                      <span className="text-[10px] font-semibold text-[#64748b]">{w.due ? `${pct}%` : '–'}</span>
                      <div className="flex h-16 w-full items-end rounded-md bg-[#eef7fc]">
                        <div
                          className={`w-full rounded-md ${pct >= 80 ? 'bg-[#28A9E8]' : pct >= 50 ? 'bg-[#68D6E8]' : 'bg-[#f3263a]/70'}`}
                          style={{ height: `${Math.max(w.due ? pct : 0, 4)}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-[#94a3b8]">{w.done}/{w.due}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {rows.length > 0 && (
            <div className="overflow-x-auto">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8]">Where you started</p>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#dceaf2] text-left text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8]">
                    <th className="pb-2 pr-3">Measure</th>
                    <th className="pb-2 pr-3">Start</th>
                    <th className="pb-2 pr-3">Now</th>
                    <th className="pb-2 text-right">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label} className="border-b border-[#eef4f8] last:border-0">
                      <td className="py-3 pr-3 font-semibold text-[#0f2a3a]">{r.label}</td>
                      <td className="whitespace-nowrap py-3 pr-3 text-[#64748b]">{r.start}</td>
                      <td className="whitespace-nowrap py-3 pr-3 font-semibold text-[#0f2a3a]">{r.now}</td>
                      <td className={`whitespace-nowrap py-3 text-right text-xs font-semibold ${r.delta?.tone ?? 'text-[#94a3b8]'}`}>{r.delta?.text ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {stats.length > 0 && (
            <div>
              <p className="mb-3 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8]">
                <TrendingUp className="size-3" /> Strength progression
              </p>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {stats.slice(0, 6).map((s) => (
                  <div key={s.name} className="rounded-xl border border-[#e3eff6] p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-[#0f2a3a]">{s.name}</p>
                      <span className="shrink-0 text-xs font-semibold text-[#1787c4]">Best {formatSet(s.best)}</span>
                    </div>
                    <Sparkline points={s.points} />
                    <p className="text-[11px] text-[#64748b]">
                      {s.points.length} session{s.points.length === 1 ? '' : 's'} · started at {formatSet(s.first)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <p className="mb-3 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8]">
                <Medal className="size-3" /> Personal records
              </p>
              {records.length === 0 ? (
                <p className="text-xs text-[#64748b]">Beat a previous best on any exercise to set a record.</p>
              ) : (
                <ul className="space-y-2">
                  {records.slice(0, 6).map((r) => (
                    <li key={`${r.name}-${r.date}`} className="flex items-center justify-between gap-3 rounded-lg bg-[#fff5f6] px-3 py-2 text-sm">
                      <span className="font-semibold text-[#0f2a3a]">{r.name}</span>
                      <span className="text-right text-xs text-[#64748b]">
                        <span className="font-semibold text-[#f3263a]">{formatSet(r)}</span> · {formatDate(r.date)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="mb-3 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[.12em] text-[#94a3b8]">
                <Award className="size-3" /> Milestones
              </p>
              {milestones.length === 0 ? (
                <p className="text-xs text-[#64748b]">Your first milestone comes with your first completed workout.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {milestones.map((m) => (
                    <span key={m} className="rounded-full bg-[#eef7fc] px-3 py-1 text-xs font-semibold text-[#1787c4]">{m}</span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
