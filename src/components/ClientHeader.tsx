import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { CircleHelp, ClipboardCheck, Dumbbell, Home, LogOut, Menu, MessageSquarePlus, Target, TrendingUp, UserRound, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { getInitials } from '../lib/queries'
import { NotificationBell } from './NotificationBell'
import { FeedbackModal } from './FeedbackButton'
import { HELP } from './Topbar'
import { Modal } from './ui'

const NAV = [
  { to: '/app', label: 'Home', icon: Home },
  { to: '/app/workouts', label: 'Workouts', icon: Dumbbell },
  { to: '/app/goals', label: 'My goals', icon: Target },
  { to: '/app/progress', label: 'My progress', icon: TrendingUp },
  { to: '/app/checkin', label: 'Weekly check-in', icon: ClipboardCheck },
  { to: '/app/profile', label: 'Profile', icon: UserRound },
]

const isActive = (path: string, to: string) => (to === '/app' ? path === '/app' : path.startsWith(to))

export function ClientHeader() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)

  useEffect(() => setMenuOpen(false), [pathname])

  const menuButton = useRef<HTMLButtonElement>(null)
  const drawer = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const opener = menuButton.current
    drawer.current?.querySelector<HTMLElement>('button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return setMenuOpen(false)
      if (e.key !== 'Tab' || !drawer.current) return
      const items = drawer.current.querySelectorAll<HTMLElement>('button')
      const first = items[0]
      const last = items[items.length - 1]
      if (!drawer.current.contains(document.activeElement)) {
        e.preventDefault()
        first?.focus()
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (!document.activeElement || document.activeElement === document.body) opener?.focus()
    }
  }, [menuOpen])

  const go = (to: string) => {
    setMenuOpen(false)
    navigate(to)
  }

  const handleSignOut = async () => {
    await signOut()
    window.location.href = '/auth'
  }

  const itemClass = 'flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition'

  return (
    <header className="sticky top-0 z-40 grid grid-cols-[1fr_auto_1fr] items-center border-b border-[#d9e9f2] bg-[#f7fbfd] px-4 py-3 lg:px-10">
      <div>
        <button
          ref={menuButton}
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          aria-expanded={menuOpen}
          className="grid size-10 place-items-center rounded-full border border-[#d9e9f2] bg-white text-[#0f2a3a] hover:bg-[#e0f2fb]"
        >
          <Menu className="size-5" />
        </button>
      </div>
      <button onClick={() => navigate('/app')} className="font-display text-[22px] font-semibold tracking-tight text-[#0f2a3a]" aria-label="KineTic home">
        kinetic<span className="text-[#f3263a]">.</span>
      </button>
      <div className="flex justify-end">
        <NotificationBell role="client" />
      </div>

      {menuOpen && createPortal(
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-[#0f2a3a]/40 backdrop-blur-sm animate-fade-in" onClick={() => setMenuOpen(false)} />
          <nav ref={drawer} className="absolute inset-y-0 left-0 flex w-[82%] max-w-[320px] flex-col bg-white shadow-2xl animate-slide-in-left">
            <div className="flex items-center justify-between border-b border-[#e3eff6] p-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#d4f4f9] text-xs font-semibold text-[#0e7490]">
                  {profile ? getInitials(profile.full_name) : '?'}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#0f2a3a]">{profile?.full_name || 'Client'}</p>
                  <p className="truncate text-xs text-[#64748b]">{profile?.email}</p>
                </div>
              </div>
              <button onClick={() => setMenuOpen(false)} aria-label="Close menu" className="grid size-9 place-items-center rounded-full text-[#64748b] hover:bg-[#eef7fc]">
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto p-3">
              {NAV.map(({ to, label, icon: Icon }) => {
                const active = isActive(pathname, to)
                return (
                  <button
                    key={to}
                    onClick={() => go(to)}
                    aria-current={active ? 'page' : undefined}
                    className={`${itemClass} ${active ? 'bg-[#e0f3fc] text-[#0f2a3a] font-semibold' : 'text-[#475569] hover:bg-[#eef7fc]'}`}
                  >
                    <Icon className={`size-5 ${active ? 'text-[#1787c4]' : ''}`} />
                    {label}
                  </button>
                )
              })}
              <div className="my-2 h-px bg-[#e3eff6]" />
              <button onClick={() => { setMenuOpen(false); setShowHelp(true) }} className={`${itemClass} text-[#475569] hover:bg-[#eef7fc]`}>
                <CircleHelp className="size-5" />Help
              </button>
              <button onClick={() => { setMenuOpen(false); setShowFeedback(true) }} className={`${itemClass} text-[#475569] hover:bg-[#eef7fc]`}>
                <MessageSquarePlus className="size-5" />Send feedback
              </button>
            </div>
            <div className="border-t border-[#e3eff6] p-3">
              <button onClick={handleSignOut} className={`${itemClass} text-[#f3263a] hover:bg-[#fde3e6]`}>
                <LogOut className="size-5" />Sign out
              </button>
            </div>
          </nav>
        </div>,
        document.body,
      )}

      {createPortal(
        <>
      <Modal open={showHelp} onClose={() => setShowHelp(false)} title="How KineTic works">
        <div className="space-y-4">
          {HELP.client.map((item) => (
            <div key={item.title} className="rounded-xl bg-[#eef7fc] p-4">
              <p className="text-sm font-semibold text-[#0f2a3a]">{item.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-[#475569]">{item.body}</p>
            </div>
          ))}
        </div>
      </Modal>
      <FeedbackModal open={showFeedback} onClose={() => setShowFeedback(false)} />
        </>,
        document.body,
      )}
    </header>
  )
}
