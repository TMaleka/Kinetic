import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { formatRelative } from '../lib/queries'
import { supabase } from '../lib/supabase'
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotifications,
  type Notification,
} from '../lib/notifications'

export function NotificationBell({ role }: { role: 'trainer' | 'client' }) {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [showNotifications, setShowNotifications] = useState(false)
  const [notifications, setNotifications] = useState<Notification[]>([])

  useEffect(() => {
    if (!profile) return
    let active = true
    const load = () =>
      fetchNotifications(profile.id)
        .then((data) => active && setNotifications(data || []))
        .catch((err) => console.error('Failed to load notifications:', err))
    load()
    const poll = window.setInterval(load, 60000)
    const channelPromise = subscribeToNotifications(profile.id, (n) => {
      setNotifications((prev) => [n, ...prev])
    })
    return () => {
      active = false
      window.clearInterval(poll)
      channelPromise.then((channel) => channel.unsubscribe())
    }
  }, [profile])

  useEffect(() => {
    if (!profile || !showNotifications) return
    fetchNotifications(profile.id)
      .then((data) => setNotifications(data || []))
      .catch((err) => console.error('Failed to load notifications:', err))
  }, [profile, showNotifications])

  const unreadCount = notifications.filter((n) => !n.read).length

  const handleMarkRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
    try {
      await markNotificationRead(id)
    } catch (err) {
      console.error(err)
    }
  }

  const handleMarkAllRead = async () => {
    if (!profile) return
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    try {
      await markAllNotificationsRead(profile.id)
    } catch (err) {
      console.error(err)
    }
  }

  const clientTarget = (n: Notification): string | null => {
    const sessionId = n.metadata?.session_id
    if (typeof sessionId === 'string' && ['workout_feedback', 'workout_reminder', 'workout_missed'].includes(n.type)) return `/app/workouts/${sessionId}`
    if (n.type === 'weekly_summary') return '/app/progress'
    if (n.type === 'checkin_due' || n.type === 'checkin_reply') return '/app/checkin'
    if (n.type === 'plan_assigned') return '/app/workouts'
    if (n.type === 'goal_updated') return '/app/goals'
    if (n.type === 'client_linked') return '/app/profile'
    return null
  }

  const trainerTarget = async (n: Notification): Promise<string | null> => {
    const m = n.metadata || {}
    const sessionId = typeof m.session_id === 'string' ? m.session_id : null
    let clientId = typeof m.client_id === 'string' ? m.client_id : null
    if (!clientId && sessionId) {
      const { data } = await supabase.from('workout_sessions').select('client_id').eq('id', sessionId).maybeSingle()
      clientId = data?.client_id ?? null
    }
    if (!clientId && typeof m.checkin_id === 'string') {
      const { data } = await supabase.from('weekly_checkins').select('client_id').eq('id', m.checkin_id).maybeSingle()
      clientId = data?.client_id ?? null
    }
    const client = (tab: string, extra = '') => (clientId ? `/trainer/clients/${clientId}?tab=${tab}${extra}` : '/trainer/clients')
    switch (n.type) {
      case 'workout_completed':
        return client('training', sessionId ? `&session=${sessionId}` : '')
      case 'checkin_submitted':
        return client('checkins')
      case 'measurement_logged':
      case 'photo_uploaded':
        return client('progress')
      case 'goal_updated':
        return '/trainer/insights#goal-reviews'
      case 'client_linked':
        return client('overview')
      case 'weekly_summary':
        return '/trainer/insights'
      default:
        return null
    }
  }

  const openNotification = async (n: Notification) => {
    if (!n.read) handleMarkRead(n.id)
    const target = role === 'client' ? clientTarget(n) : await trainerTarget(n).catch(() => null)
    if (target) {
      setShowNotifications(false)
      navigate(target)
    }
  }

  return (
    <div className="relative">
      <button
        onClick={() => setShowNotifications((v) => !v)}
        aria-label="Notifications"
        className="relative grid size-9 place-items-center rounded-full border border-[#d9e9f2] text-[#64748b] hover:bg-[#e0f2fb]"
      >
        <Bell className="size-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 grid min-w-[16px] place-items-center rounded-full bg-[#f3263a] px-1 text-[9px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
      {showNotifications && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setShowNotifications(false)} />
          <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#d9e9f2] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#dceaf2] p-4">
              <h3 className="font-display text-sm font-semibold text-[#0f2a3a]">Notifications</h3>
              <div className="flex items-center gap-3">
                {unreadCount > 0 && (
                  <button onClick={handleMarkAllRead} className="text-xs font-semibold text-[#1787c4]">
                    Mark all read
                  </button>
                )}
                <button onClick={() => setShowNotifications(false)} aria-label="Close" className="text-[#94a3b8]">
                  <X className="size-4" />
                </button>
              </div>
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              {notifications.length ? (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => openNotification(n)}
                    className={`flex w-full items-start gap-3 border-b border-[#f1f5f9] p-4 text-left last:border-0 hover:bg-[#eef7fc] ${
                      n.read ? '' : 'bg-[#eaf6fd]'
                    }`}
                  >
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-[#1787c4]'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-[#1e293b]">{n.title}</span>
                      <span className="mt-0.5 block text-xs text-[#475569]">{n.message}</span>
                      <span className="mt-1 block text-[10px] text-[#94a3b8]">{formatRelative(n.created_at)}</span>
                    </span>
                  </button>
                ))
              ) : (
                <p className="p-8 text-center text-sm text-[#64748b]">No notifications yet</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
