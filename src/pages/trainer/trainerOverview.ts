import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { todayISO, addDays, toLocalISO, adherencePercent } from '../../lib/queries'
import { checkinFlags, fetchCheckins, weekStartISO } from '../../lib/checkins'
import { coachingInsights, fetchSessionsWithLogs, type ClientStatus } from '../../lib/progress'
import { lastWeekStart, summarizeWeek, thisWeekStart, type WeekSummary } from '../../lib/weeklySummary'
import { sendTrainerWeeklyRecap } from '../../components/WeeklySummary'

export type AttentionItem = {
  clientId: string
  clientName: string
  avatarUrl: string | null
  phone?: string | null
  reason: 'missed_workout' | 'no_activity' | 'new_photo' | 'checkin_flag'
  details: string
}

export type TrainerOverview = ReturnType<typeof useTrainerOverview>

export function useTrainerOverview() {
  const { profile } = useAuth()
  const [loading, setLoading] = useState(true)
  const [activeClientsCount, setActiveClientsCount] = useState(0)
  const [todayStats, setTodayStats] = useState({ total: 0, completed: 0 })
  const [weeklyAdherence, setWeeklyAdherence] = useState<{ percent: number; due: number }>({ percent: 0, due: 0 })
  const [attentionItems, setAttentionItems] = useState<AttentionItem[]>([])
  const [recentActivity, setRecentActivity] = useState<any[]>([])
  const [pendingGoalReviews, setPendingGoalReviews] = useState<any[]>([])
  const [error, setError] = useState('')
  const [week, setWeek] = useState<{ start: string; isLast: boolean; scheduled: number; due: number; done: number; pbs: number; checkedIn: number | null } | null>(null)
  const [statusCounts, setStatusCounts] = useState<Record<ClientStatus, number>>({ behind: 0, improving: 0, on_track: 0, no_plan: 0 })
  const [checkinSummary, setCheckinSummary] = useState<{ done: number; missing: { id: string; name: string; phone: string | null }[] } | null>(null)

  useEffect(() => {
    if (!profile) return
    loadDashboard()
  }, [profile])

  const loadDashboard = async () => {
    if (!profile) return
    
    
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


      // Last 7 days (incl. today) for weekly adherence and yesterday's comparison
      const { data: weekSessions } = await supabase
        .from('workout_sessions')
        .select('status, scheduled_date')
        .in('client_id', clientIds.length ? clientIds : ['00000000-0000-0000-0000-000000000000'])
        .gte('scheduled_date', toLocalISO(addDays(new Date(), -6)))
        .lte('scheduled_date', today)
      const recent = weekSessions || []
      setWeeklyAdherence({ percent: adherencePercent(recent), due: recent.length })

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

      setAttentionItems(items)

      if (clientIds.length) {
        const since = toLocalISO(addDays(new Date(), -42))
        const [rows, measurements, metrics] = await Promise.all([
          fetchSessionsWithLogs(clientIds),
          supabase.from('measurements').select('client_id, logged_at').in('client_id', clientIds),
          supabase.from('goal_metrics').select('client_id, logged_at').in('client_id', clientIds),
        ])
        const lastLog = new Map<string, string>()
        for (const row of [...(measurements.data || []), ...(metrics.data || [])] as { client_id: string; logged_at: string }[]) {
          const prev = lastLog.get(row.client_id)
          if (!prev || row.logged_at > prev) lastLog.set(row.client_id, row.logged_at)
        }
        const counts: Record<ClientStatus, number> = { behind: 0, improving: 0, on_track: 0, no_plan: 0 }
        clientIds.forEach((id: string) => {
          const own = rows.filter((s) => s.client_id === id && s.scheduled_date >= since)
          counts[coachingInsights(own, lastLog.get(id) ?? null).status]++
        })
        setStatusCounts(counts)

        let checkinRows: { client_id: string; week_start: string }[] | null = null
        try {
          checkinRows = await fetchCheckins(clientIds, 500)
        } catch (err) {
          console.error(err)
        }
        sendTrainerWeeklyRecap(profile.id, clientIds.map((id: string) => ({ id })), rows, checkinRows)
        const isLast = new Date().getDay() === 1
        const start = isLast ? lastWeekStart() : thisWeekStart()
        const sums = clientIds.map((id: string) => summarizeWeek(rows.filter((s) => s.client_id === id), start))
        const total = (f: (s: WeekSummary) => number) => sums.reduce((n: number, s: WeekSummary) => n + f(s), 0)
        setWeek({
          start,
          isLast,
          scheduled: total((s) => s.scheduled),
          due: total((s) => s.due),
          done: total((s) => s.done),
          pbs: total((s) => s.prs.length),
          checkedIn: checkinRows ? new Set(checkinRows.filter((r) => r.week_start === start).map((r) => r.client_id)).size : null,
        })
      }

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

  return {
    loading,
    error,
    reload: loadDashboard,
    activeClientsCount,
    todayStats,
    weeklyAdherence,
    attentionItems,
    recentActivity,
    pendingGoalReviews,
    checkinSummary,
    week,
    statusCounts,
    reviewGoal,
  }
}
