import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { addDays, toLocalISO, todayISO } from '../../lib/queries'
import { fetchCheckins, type WeeklyCheckin } from '../../lib/checkins'
import { fetchSessionsWithLogs, formatSet, type PersonalRecord, type SessionWithLogs } from '../../lib/progress'
import { thisWeekStart } from '../../lib/weeklySummary'
import { fetchProgrammes } from '../../lib/programme'
import { sendTrainerWeeklyRecap } from '../../components/WeeklySummary'
import {
  buildClientSnapshot,
  clientPath,
  recentRecords,
  sortAttention,
  strengthGains,
  type ClientSnapshot,
  type StrengthGain,
} from '../../lib/clientStatus'

export type FeedKind = 'workout' | 'pb' | 'checkin' | 'measurement' | 'photo' | 'feedback' | 'joined'

export type FeedItem = {
  key: string
  clientId: string
  clientName: string
  kind: FeedKind
  title: string
  detail?: string
  at: string
  to: string
}

export type ClientRecord = PersonalRecord & { clientId: string; clientName: string }

const FEED_DAYS = 14

export type TrainerOverview = ReturnType<typeof useTrainerOverview>

export function useTrainerOverview() {
  const { profile } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [clients, setClients] = useState<ClientSnapshot[]>([])
  const [feed, setFeed] = useState<FeedItem[]>([])
  const [records, setRecords] = useState<ClientRecord[]>([])
  const [gains, setGains] = useState<StrengthGain[]>([])
  const [today, setToday] = useState({ scheduled: 0, completed: 0 })
  const [checkins, setCheckins] = useState<WeeklyCheckin[] | null>([])
  const [pendingGoalReviews, setPendingGoalReviews] = useState<any[]>([])

  useEffect(() => {
    if (!profile) return
    load()
  }, [profile])

  const load = async () => {
    if (!profile) return
    setError('')
    try {
      const { data: links, error: linkError } = await supabase
        .from('trainer_client_links')
        .select('client_id, started_at, goals, client:profiles!client_id(id, full_name, avatar_url, phone)')
        .eq('trainer_id', profile.id)
        .eq('status', 'active')
      if (linkError) throw linkError
      const ids = (links || []).map((l: any) => l.client_id as string)
      if (ids.length === 0) {
        setClients([])
        setFeed([])
        setRecords([])
        setGains([])
        setToday({ scheduled: 0, completed: 0 })
        setCheckins([])
        setPendingGoalReviews([])
        return
      }

      const since = toLocalISO(addDays(new Date(), -FEED_DAYS))
      const [rows, checkinRows, goals, measurements, metrics, activity, feedback, programmes] = await Promise.all([
        fetchSessionsWithLogs(ids),
        fetchCheckins(ids, 500).catch((err) => {
          console.error('Check-ins failed to load:', err)
          return null
        }),
        supabase.from('client_goals').select('*, client:profiles!client_id(full_name)').in('client_id', ids).order('created_at', { ascending: false }),
        supabase.from('measurements').select('client_id, logged_at').in('client_id', ids),
        supabase.from('goal_metrics').select('client_id, logged_at').in('client_id', ids),
        supabase
          .from('activity_timeline')
          .select('id, client_id, event_type, title, created_at')
          .in('client_id', ids)
          .in('event_type', ['measurement_logged', 'photo_uploaded'])
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('workout_sessions')
          .select('id, client_id, title, feedback_at')
          .in('client_id', ids)
          .not('feedback_at', 'is', null)
          .gte('feedback_at', since)
          .order('feedback_at', { ascending: false })
          .limit(20),
        fetchProgrammes(ids).catch((err) => {
          console.error('Programmes failed to load:', err)
          return {} as Awaited<ReturnType<typeof fetchProgrammes>>
        }),
      ])

      const lastLog = new Map<string, string>()
      for (const row of [...(measurements.data || []), ...(metrics.data || [])] as { client_id: string; logged_at: string }[]) {
        const prev = lastLog.get(row.client_id)
        if (!prev || row.logged_at > prev) lastLog.set(row.client_id, row.logged_at)
      }
      const goalRows = goals.data || []
      const byClient = new Map<string, SessionWithLogs[]>()
      for (const s of rows) byClient.set(s.client_id, [...(byClient.get(s.client_id) || []), s])

      const names = new Map<string, string>()
      const snapshots = (links || []).map((l: any) => {
        const name = l.client?.full_name || 'Client'
        names.set(l.client_id, name)
        return buildClientSnapshot({
          id: l.client_id,
          name,
          avatarUrl: l.client?.avatar_url,
          phone: l.client?.phone,
          startedAt: l.started_at,
          sessions: byClient.get(l.client_id) || [],
          checkins: (checkinRows || []).filter((c) => c.client_id === l.client_id),
          goalRows: goalRows.filter((g: any) => g.client_id === l.client_id),
          linkGoal: l.goals,
          lastProgressLog: lastLog.get(l.client_id) ?? null,
          programme: programmes[l.client_id] ?? null,
        })
      })
      snapshots.sort((a, b) => a.name.localeCompare(b.name))

      const t = todayISO()
      const doneDate = (s: SessionWithLogs) => (s.completed_at ? toLocalISO(new Date(s.completed_at)) : s.scheduled_date)
      setToday({
        scheduled: rows.filter((s) => s.scheduled_date === t).length,
        completed: rows.filter((s) => s.status === 'completed' && doneDate(s) === t).length,
      })

      const items: FeedItem[] = []
      const allRecords: ClientRecord[] = []
      const allGains: (StrengthGain & { score: number })[] = []
      for (const id of ids) {
        const own = byClient.get(id) || []
        const clientName = names.get(id) || 'Client'
        for (const s of own) {
          if (s.status !== 'completed' || !s.completed_at || doneDate(s) < since) continue
          const sets = (s.session_logs || []).filter((l) => l.completed).length
          items.push({ key: `w:${s.id}`, clientId: id, clientName, kind: 'workout', title: `Completed ${s.title}`, detail: sets ? `${sets} sets` : undefined, at: s.completed_at, to: clientPath(id, 'training', `&session=${s.id}`) })
        }
        for (const r of recentRecords(own, 28)) {
          allRecords.push({ ...r, clientId: id, clientName })
          if (r.date < since) continue
          const at = own.find((s) => s.status === 'completed' && doneDate(s) === r.date)?.completed_at || `${r.date}T12:00:00`
          items.push({ key: `pb:${id}:${r.name}:${r.date}`, clientId: id, clientName, kind: 'pb', title: `New personal best: ${r.name}`, detail: formatSet(r.set), at, to: clientPath(id, 'progress') })
        }
        allGains.push(...strengthGains(id, clientName, own))
      }
      for (const c of checkinRows || []) {
        if (c.created_at.slice(0, 10) < since) continue
        items.push({ key: `c:${c.id}`, clientId: c.client_id, clientName: names.get(c.client_id) || 'Client', kind: 'checkin', title: 'Sent their weekly check-in', at: c.created_at, to: clientPath(c.client_id, 'checkins') })
      }
      for (const a of activity.data || []) {
        const kind: FeedKind = a.event_type === 'photo_uploaded' ? 'photo' : 'measurement'
        items.push({ key: `a:${a.id}`, clientId: a.client_id, clientName: names.get(a.client_id) || 'Client', kind, title: a.title, at: a.created_at, to: clientPath(a.client_id, 'progress') })
      }
      for (const f of feedback.data || []) {
        items.push({ key: `f:${f.id}`, clientId: f.client_id, clientName: names.get(f.client_id) || 'Client', kind: 'feedback', title: `You gave feedback on ${f.title}`, at: f.feedback_at, to: clientPath(f.client_id, 'training', `&session=${f.id}`) })
      }
      for (const l of links || []) {
        if (l.started_at && l.started_at.slice(0, 10) >= since) {
          items.push({ key: `j:${l.client_id}`, clientId: l.client_id, clientName: names.get(l.client_id) || 'Client', kind: 'joined', title: 'Joined as your client', at: l.started_at, to: clientPath(l.client_id, 'overview') })
        }
      }
      items.sort((a, b) => b.at.localeCompare(a.at))

      setClients(snapshots)
      setFeed(items.slice(0, 30))
      setRecords(allRecords.sort((a, b) => b.date.localeCompare(a.date)))
      setGains(allGains.sort((a, b) => b.score - a.score))
      setCheckins(checkinRows)
      setPendingGoalReviews(goalRows.filter((g: any) => g.status === 'pending'))
      sendTrainerWeeklyRecap(profile.id, ids.map((id) => ({ id })), rows, checkinRows)
    } catch (err) {
      console.error('Dashboard error:', err)
      setError('Failed to load dashboard data. Please refresh the page.')
    } finally {
      setLoading(false)
    }
  }

  const derived = useMemo(() => {
    const weekStart = thisWeekStart()
    const sum = (f: (c: ClientSnapshot) => number) => clients.reduce((n, c) => n + f(c), 0)
    const due = sum((c) => c.week.due)
    const done = sum((c) => c.week.done)
    const checkedIn = checkins ? new Set(checkins.filter((c) => c.week_start === weekStart).map((c) => c.client_id)) : null
    return {
      attention: sortAttention(clients.flatMap((c) => c.attention)),
      counts: {
        active: clients.length,
        attention: clients.filter((c) => c.status === 'attention').length,
        onTrack: clients.filter((c) => c.status === 'on_track').length,
        improving: clients.filter((c) => c.improving).length,
        noPlan: clients.filter((c) => c.status === 'no_plan').length,
      },
      goals: {
        total: clients.filter((c) => c.programme).length,
        on_track: clients.filter((c) => c.programme?.status === 'on_track').length,
        at_risk: clients.filter((c) => c.programme?.status === 'at_risk').length,
        behind: clients.filter((c) => c.programme?.status === 'behind').length,
        ahead: clients.filter((c) => c.programme?.status === 'ahead').length,
      },
      week: {
        start: weekStart,
        scheduled: sum((c) => c.week.scheduled),
        due,
        done,
        remaining: sum((c) => c.week.upcoming),
        percent: due ? Math.round((done / due) * 100) : null,
        pbs: sum((c) => c.week.prs.length),
        checkedIn: checkedIn ? checkedIn.size : null,
      },
      checkinMissing: checkedIn ? clients.filter((c) => !checkedIn.has(c.id)) : [],
    }
  }, [clients, checkins])

  const reviewGoal = async (goal: any, action: 'confirm' | 'adjust' | 'reject', adjustedGoal?: string, feedback?: string) => {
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
      load()
    } catch (err: any) {
      console.error('Goal review failed:', err)
      alert(`Could not save goal review: ${err?.message || 'Unknown error'}`)
    }
  }

  return { loading, error, reload: load, clients, feed, records, gains, today, checkins, pendingGoalReviews, reviewGoal, ...derived }
}
