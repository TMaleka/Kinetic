import { useState } from 'react';
import { CircleHelp, ChevronRight, LogOut } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { useAuth } from '../context/AuthContext';
import { getInitials } from '../lib/queries';
import { NotificationBell } from './NotificationBell';
import { Modal } from './ui';
import { FeedbackButton } from './FeedbackButton';

type Role = 'trainer' | 'client';
type Screen = 'dashboard' | 'goals' | 'clients' | 'client-detail' | 'plans' | 'builder' | 'progress' | 'workouts' | 'profile' | 'session';

interface TopbarProps {
  role: Role;
  setScreen: (s: Screen) => void;
}

export const HELP: Record<Role, { title: string; body: string }[]> = {
  trainer: [
    { title: 'Invite clients', body: 'Go to Clients → Invite client. Share the invite code with your client; they accept it from their Profile page after signing up with the same email.' },
    { title: 'Build a plan', body: 'Workout plans → Create plan. Add days and exercises, then either assign it to a client straight away or save it as a template.' },
    { title: 'Assign workouts', body: 'Open a client and click "Assign workout". Keep "Schedule sessions automatically" ticked so the workouts appear on the client\'s calendar.' },
    { title: 'Review goals', body: 'New clients\' onboarding goals appear on your Overview under "Pending goal reviews".' },
    { title: 'Check-ins and nudges', body: 'Clients send a weekly check-in from their Today screen. Read and reply on the client\'s page. Use the WhatsApp buttons to nudge clients who missed a session or haven\'t checked in.' },
  ],
  client: [
    { title: 'Connect with a trainer', body: 'Ask your trainer to invite you using the email you signed up with. Pending invitations show on your Profile page.' },
    { title: 'Do a workout', body: 'On Home, tap Start now, or open Workouts from the menu and tap a scheduled session. Log your reps and weight, tick each set, then complete the workout.' },
    { title: 'Track progress', body: 'Use Progress in the menu (or Log progress on Home) to log your readings and add progress photos. Your trainer can see these too.' },
    { title: 'Weekly check-in and reminders', body: 'Send your weekly check-in from Check-in in the menu. On Workouts, tap "Remind me: add to calendar" to get alerts on your phone before each workout.' },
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
  const [showHelp, setShowHelp] = useState(false)
  const handleSignOut = async () => {
    await signOut()
    window.location.href = '/auth'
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
        <NotificationBell role={role} />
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
