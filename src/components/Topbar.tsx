import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CircleHelp, Bell, ChevronRight, LogOut, X } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { useAuth } from '../context/AuthContext';
import { formatRelative, getInitials } from '../lib/queries';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotifications,
  type Notification,
} from '../lib/notifications';
import { Modal } from './ui';
import { FeedbackButton } from './FeedbackButton';

type Role = 'trainer' | 'client';
type Screen = 'dashboard' | 'goals' | 'clients' | 'client-detail' | 'plans' | 'builder' | 'progress' | 'workouts' | 'profile' | 'session';

interface TopbarProps {
  role: Role;
  setScreen: (s: Screen) => void;
}

const HELP: Record<Role, { title: string; body: string }[]> = {
  trainer: [
    { title: 'Invite clients', body: 'Go to Clients → Invite client. Share the invite code with your client; they accept it from their Profile page after signing up with the same email.' },
    { title: 'Build a plan', body: 'Workout plans → Create plan. Add days and exercises, then either assign it to a client straight away or save it as a template.' },
    { title: 'Assign workouts', body: 'Open a client and click "Assign workout". Keep "Schedule sessions automatically" ticked so the workouts appear on the client\'s calendar.' },
    { title: 'Review goals', body: 'New clients\' onboarding goals appear on your Overview under "Pending goal reviews".' },
    { title: 'Check-ins and nudges', body: 'Clients send a weekly check-in from their Today screen. Read and reply on the client\'s page. Use the WhatsApp buttons to nudge clients who missed a session or haven\'t checked in.' },
  ],
  client: [
    { title: 'Connect with a trainer', body: 'Ask your trainer to invite you using the email you signed up with. Pending invitations show on your Profile page.' },
    { title: 'Do a workout', body: 'Open Workouts (or Today) and tap a scheduled session. Log your reps and weight, tick each set, then complete the workout.' },
    { title: 'Track progress', body: 'Use My progress to log your weight and add progress photos. Your trainer can see these too.' },
    { title: 'Weekly check-in and reminders', body: 'Send your weekly check-in from the Today screen. On Workouts, tap "Remind me: add to calendar" to get alerts on your phone before each workout.' },
  ],
};

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark />
      <span className="font-display text-[19px] font-semibold tracking-tight text-[#0f2a3a]">
        kinetic<span className="text-[#f3263a]">.</span>
      </span>
    </div>
  );
}

function Avatar({ initials, className = '' }: { initials: string; className?: string }) {
  return (
    <div className={`grid size-9 shrink-0 place-items-center rounded-full bg-[#d4f4f9] text-xs font-semibold text-[#0e7490] ${className}`}>
      {initials}
    </div>
  );
}

export default function Topbar({ role, setScreen }: TopbarProps) {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [showHelp, setShowHelp] = useState(false)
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

  const handleSignOut = async () => {
    await signOut()
    window.location.href = '/auth'
  }

  const openNotification = (n: Notification) => {
    if (!n.read) handleMarkRead(n.id)
    const sessionId = n.metadata?.session_id
    if (role === 'client' && typeof sessionId === 'string' && ['workout_feedback', 'workout_reminder', 'workout_missed'].includes(n.type)) {
      setShowNotifications(false)
      navigate(`/app/workouts/${sessionId}`)
    } else if (n.type === 'weekly_summary') {
      setShowNotifications(false)
      navigate(role === 'client' ? '/app' : '/trainer')
    }
  }

  const initials = profile ? getInitials(profile.full_name) : '?'
  const userName = profile?.full_name || 'User'

  return (
    <header className="topbar">
      <div className="flex items-center gap-3">
        <div className="lg:hidden">
          <Logo />
        </div>
        <div className="hidden items-center gap-2 text-xs text-[#94a3b8] md:flex">
          <span>Workspace</span>
          <ChevronRight className="size-3" />
          <span className="text-[#334155]">{role === 'trainer' ? 'Trainer overview' : 'My space'}</span>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <FeedbackButton />
        <button
          onClick={() => setShowHelp(true)}
          aria-label="Help"
          className="hidden size-9 place-items-center rounded-full border border-[#d9e9f2] text-[#64748b] hover:bg-[#e0f2fb] sm:grid"
        >
          <CircleHelp className="size-4" />
        </button>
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
              <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-[#d9e9f2] bg-white shadow-xl">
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
        <div className="ml-2 hidden h-8 w-px bg-[#d9e9f2] sm:block" />
        <button
          onClick={() => setScreen('profile')}
          className="flex items-center gap-2 text-left"
        >
          <Avatar initials={initials} className="size-8" />
          <span className="hidden text-xs font-semibold text-[#1e293b] sm:block">
            {userName}
          </span>
        </button>
        <button
          onClick={handleSignOut}
          aria-label="Sign out"
          className="hidden size-9 place-items-center rounded-full border border-[#d9e9f2] text-[#64748b] hover:bg-[#fde3e6] sm:grid"
        >
          <LogOut className="size-4" />
        </button>
      </div>

      <Modal open={showHelp} onClose={() => setShowHelp(false)} title="How KineTic works">
        <div className="space-y-4">
          {HELP[role].map((item) => (
            <div key={item.title} className="rounded-xl bg-[#eef7fc] p-4">
              <p className="text-sm font-semibold text-[#0f2a3a]">{item.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-[#475569]">{item.body}</p>
            </div>
          ))}
        </div>
      </Modal>
    </header>
  );
}
