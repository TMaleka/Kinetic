import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownRight, ArrowUpRight, CalendarCheck, Check, Share2, Trophy } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Spinner } from './ui'
import { ShareModal, type ShareRequest } from './ShareModal'
import { weekShare } from '../lib/shareCard'
import { fetchSessionsWithLogs, formatKg, type SessionWithLogs } from '../lib/progress'
import {
  ensureWeeklySummaryNotification,
  lastWeekStart,
  summarizeWeek,
  thisWeekStart,
  weekDays,
  weekRangeLabel,
  type WeekSummary,
} from '../lib/weeklySummary'

type Which = 'last' | 'this'

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

function WeekTabs({ which, setWhich }: { which: Which; setWhich: (w: Which) => void }) {
  return (
    <div className="flex rounded-xl bg-[#eef7fc] p-1 text-xs font-semibold">
      {(['last', 'this'] as Which[]).map((w) => (
        <button
          key={w}
          onClick={() => setWhich(w)}
          className={`rounded-lg px-3 py-1.5 ${which === w ? 'bg-white text-[#0f2a3a] shadow-sm' : 'text-[#64748b]'}`}
        >
          {w === 'last' ? 'Last week' : 'This week'}
        </button>
      ))}
    </div>
  )
}

function Tile({ label, value, detail }: { label: string; value: string; detail?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[#e3eff6] p-3">
      <p className="text-xs text-[#64748b]">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold text-[#0f2a3a]">{value}</p>
      {detail && <div className="mt-0.5 text-xs text-[#64748b]">{detail}</div>}
    </div>
  )
}

function Trend({ now, before }: { now: number | null; before: number | null }) {
  if (now === null || before === null || now === before) return before !== null && now !== null ? <span>Same as the week before</span> : null
  const up = now > before
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span className={`inline-flex items-center gap-0.5 ${up ? 'text-[#075a38]' : 'text-[#f3263a]'}`}>
      <Icon className="size-3" />
      {up ? 'Up' : 'Down'} from {before}%
    </span>
  )
}

function SummaryTiles({ s, which }: { s: WeekSummary; which: Which }) {
  return (
    <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
      <Tile
        label="Workouts"
        value={`${s.done} of ${which === 'this' ? s.scheduled : s.due}`}
        detail={which === 'this' && s.upcoming > 0 ? `${s.upcoming} still to come` : undefined}
      />
      <Tile label="Consistency" value={s.percent === null ? '—' : `${s.percent}%`} detail={<Trend now={s.percent} before={s.prevPercent} />} />
      <Tile label="Sets done" value={String(s.sets)} />
      <Tile label="Total lifted" value={s.volume > 0 ? `${formatKg(s.volume)} kg` : '—'} />
    </div>
  )
}

export function sendClientWeeklyRecap(clientId: string, rows: SessionWithLogs[]) {
  const last = summarizeWeek(rows, lastWeekStart())
  if (last.due === 0) return
  const pbs = last.prs.length ? `, ${plural(last.prs.length, 'personal best')}` : ''
  ensureWeeklySummaryNotification(
    clientId,
    last.weekStart,
    'Your week in review',
    `${weekRangeLabel(last.weekStart)}: ${last.done} of ${plural(last.due, 'workout')} done${pbs}. Every workout moves you forward.`,
  ).catch((err) => console.error('Weekly summary notification failed', err))
}

export function ClientWeeklySummary({ clientId }: { clientId: string }) {
  const [sessions, setSessions] = useState<SessionWithLogs[] | null>(null)
  const [which, setWhich] = useState<Which>(new Date().getDay() === 1 ? 'last' : 'this')
  const [share, setShare] = useState<ShareRequest | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchSessionsWithLogs([clientId])
      .then((rows) => {
        if (cancelled) return
        setSessions(rows)
        sendClientWeeklyRecap(clientId, rows)
      })
      .catch((err) => console.error('Failed to load weekly summary', err))
    return () => {
      cancelled = true
    }
  }, [clientId])

  const summary = useMemo(
    () => (sessions ? summarizeWeek(sessions, which === 'last' ? lastWeekStart() : thisWeekStart()) : null),
    [sessions, which],
  )

  if (sessions && sessions.length === 0) return null

  return (
    <section className="card p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-[#0f2a3a]">
            <CalendarCheck className="size-5 text-[#28A9E8]" /> Your week
          </h2>
          <p className="mt-1 text-xs text-[#64748b]">{summary ? weekRangeLabel(summary.weekStart) : ' '}</p>
        </div>
        <WeekTabs which={which} setWhich={setWhich} />
      </div>
      {!summary ? (
        <div className="grid place-items-center py-8"><Spinner /></div>
      ) : summary.scheduled === 0 && summary.done === 0 ? (
        <p className="mt-4 text-sm text-[#64748b]">No workouts were scheduled {which === 'last' ? 'last week' : 'this week'}.</p>
      ) : (
        <>
          <SummaryTiles s={summary} which={which} />
          {summary.prs.length > 0 && (
            <div className="mt-4">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[.12em] text-[#f3263a]">
                <Trophy className="size-3.5" /> {plural(summary.prs.length, 'personal best')}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {summary.prs.map((p) => (
                  <span key={p.name} className="rounded-full bg-[#fde3e6] px-3 py-1 text-xs font-semibold text-[#b5172a]">
                    {p.name} · {p.set}
                  </span>
                ))}
              </div>
            </div>
          )}
          {summary.done > 0 && sessions && (
            <button
              onClick={() =>
                setShare(
                  weekShare({
                    rangeLabel: weekRangeLabel(summary.weekStart),
                    weekStart: summary.weekStart,
                    done: summary.done,
                    planned: summary.scheduled,
                    percent: summary.percent,
                    days: weekDays(sessions, summary.weekStart).map((d) => d.mark),
                    sets: summary.sets,
                    volume: summary.volume,
                    prs: summary.prs.length,
                  }),
                )
              }
              className="mt-4 flex items-center gap-1.5 rounded-full bg-[#fde3e6] px-3 py-1.5 text-xs font-semibold text-[#d01a2d] hover:bg-[#fbd0d5]"
            >
              <Share2 className="size-3.5" />Share {which === 'last' ? 'last week' : 'my week'}
            </button>
          )}
        </>
      )}
      <ShareModal request={share} onClose={() => setShare(null)} />
    </section>
  )
}

export function sendTrainerWeeklyRecap(
  trainerId: string,
  list: { id: string }[],
  rows: SessionWithLogs[],
  checkinRows: { client_id: string; week_start: string }[] | null,
) {
  const week = lastWeekStart()
  const last = list.map((c) => summarizeWeek(rows.filter((s) => s.client_id === c.id), week))
  const due = last.reduce((n, s) => n + s.due, 0)
  if (due > 0) {
    const done = last.reduce((n, s) => n + s.done, 0)
    const pbs = last.reduce((n, s) => n + s.prs.length, 0)
    const active = last.filter((s) => s.due > 0).length
    const checked = checkinRows ? new Set(checkinRows.filter((r) => r.week_start === week).map((r) => r.client_id)).size : null
    const parts = [`${done} of ${plural(due, 'workout')} done (${Math.round((done / due) * 100)}%)`, plural(pbs, 'personal best')]
    if (checked !== null) parts.push(`${checked} of ${plural(list.length, 'client')} checked in`)
    ensureWeeklySummaryNotification(
      trainerId,
      week,
      'Weekly overview',
      `${weekRangeLabel(week)}: ${parts.join(', ')}. ${plural(active, 'client')} had workouts scheduled.`,
    ).catch((err) => console.error('Weekly overview notification failed', err))
  }
}

type ClientWeek = { id: string; name: string; summary: WeekSummary; checkedIn: boolean | null }

export function TrainerWeeklyOverview({ trainerId }: { trainerId: string }) {
  const [clients, setClients] = useState<{ id: string; name: string }[] | null>(null)
  const [sessions, setSessions] = useState<SessionWithLogs[]>([])
  const [checkins, setCheckins] = useState<{ client_id: string; week_start: string }[] | null>(null)
  const [which, setWhich] = useState<Which>(new Date().getDay() === 1 ? 'last' : 'this')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { data: links } = await supabase
          .from('trainer_client_links')
          .select('client_id, client:profiles!client_id(full_name)')
          .eq('trainer_id', trainerId)
          .eq('status', 'active')
        const list = (links || []).map((l: any) => ({ id: l.client_id as string, name: (l.client?.full_name as string) || 'Client' }))
        const ids = list.map((c) => c.id)
        const [rows, ci] = await Promise.all([
          fetchSessionsWithLogs(ids),
          ids.length
            ? supabase.from('weekly_checkins').select('client_id, week_start').in('client_id', ids).gte('week_start', lastWeekStart())
            : Promise.resolve({ data: [], error: null }),
        ])
        if (cancelled) return
        const checkinRows = ci.error ? null : ((ci.data || []) as { client_id: string; week_start: string }[])
        setSessions(rows)
        setCheckins(checkinRows)
        setClients(list)

        sendTrainerWeeklyRecap(trainerId, list, rows, checkinRows)
      } catch (err) {
        console.error('Failed to load weekly overview', err)
        if (!cancelled) setClients([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [trainerId])

  const week = which === 'last' ? lastWeekStart() : thisWeekStart()
  const rows: ClientWeek[] = useMemo(
    () =>
      (clients || [])
        .map((c) => ({
          ...c,
          summary: summarizeWeek(sessions.filter((s) => s.client_id === c.id), week),
          checkedIn: checkins ? checkins.some((r) => r.client_id === c.id && r.week_start === week) : null,
        }))
        .sort((a, b) => (a.summary.percent ?? 101) - (b.summary.percent ?? 101) || a.name.localeCompare(b.name)),
    [clients, sessions, checkins, week],
  )

  if (clients && clients.length === 0) return null

  const total = (f: (s: WeekSummary) => number) => rows.reduce((n, r) => n + f(r.summary), 0)
  const due = total((s) => s.due)
  const done = total((s) => s.done)
  const scheduled = total((s) => s.scheduled)
  const pbs = total((s) => s.prs.length)
  const checked = rows.filter((r) => r.checkedIn).length

  return (
    <section className="card p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-[#0f2a3a]">
            <CalendarCheck className="size-5 text-[#28A9E8]" /> {which === 'last' ? 'Weekly overview' : 'This week so far'}
          </h2>
          <p className="mt-1 text-xs text-[#64748b]">{weekRangeLabel(week)} · lowest consistency first</p>
        </div>
        <WeekTabs which={which} setWhich={setWhich} />
      </div>
      {!clients ? (
        <div className="grid place-items-center py-8"><Spinner /></div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile label="Workouts done" value={`${done} of ${which === 'this' ? scheduled : due}`} />
            <Tile label="Consistency" value={due ? `${Math.round((done / due) * 100)}%` : '—'} />
            <Tile label="Personal bests" value={String(pbs)} />
            <Tile label="Checked in" value={checkins ? `${checked} of ${rows.length}` : '—'} />
          </div>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="text-xs text-[#64748b]">
                <tr className="border-b border-[#e3eff6]">
                  <th className="py-2 font-medium">Client</th>
                  <th className="py-2 font-medium">Workouts</th>
                  <th className="py-2 font-medium">Consistency</th>
                  <th className="py-2 font-medium">Personal bests</th>
                  {checkins && <th className="py-2 font-medium">Check-in</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-[#f1f5f9] last:border-0">
                    <td className="py-2.5">
                      <Link to={`/trainer/clients/${r.id}`} className="font-semibold text-[#0f2a3a] hover:text-[#1787c4]">{r.name}</Link>
                    </td>
                    <td className="py-2.5 text-[#475569]">
                      {r.summary.scheduled === 0 ? <span className="text-[#94a3b8]">None scheduled</span> : `${r.summary.done} of ${which === 'this' ? r.summary.scheduled : r.summary.due}`}
                    </td>
                    <td className="py-2.5">
                      {r.summary.percent === null ? (
                        <span className="text-[#94a3b8]">—</span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#e3eff6]">
                            <div
                              className={`h-full rounded-full ${r.summary.percent >= 75 ? 'bg-[#075a38]' : r.summary.percent >= 50 ? 'bg-[#28A9E8]' : 'bg-[#f3263a]'}`}
                              style={{ width: `${r.summary.percent}%` }}
                            />
                          </div>
                          <span className="text-xs text-[#475569]">{r.summary.percent}%</span>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 text-xs text-[#475569]">
                      {r.summary.prs.length === 0 ? <span className="text-[#94a3b8]">—</span> : r.summary.prs.slice(0, 2).map((p) => `${p.name} ${p.set}`).join(', ') + (r.summary.prs.length > 2 ? ` +${r.summary.prs.length - 2}` : '')}
                    </td>
                    {checkins && (
                      <td className="py-2.5">
                        {r.checkedIn ? <Check className="size-4 text-[#075a38]" /> : <span className="text-xs text-[#94a3b8]">Not yet</span>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
