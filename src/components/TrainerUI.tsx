import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Camera, ChevronRight, Flag, ClipboardCheck, Dumbbell, MessageCircle, MessageSquareText, Ruler, Target, TrendingDown, Trophy, UserPlus } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { formatRelative, getInitials } from '../lib/queries'
import { nudgeMessage, whatsappLink, type NudgeReason } from '../lib/reminders'
import { IMPROVING_STYLE, STATUS_LABEL, STATUS_STYLE, type AttentionItem, type ClientStatus } from '../lib/clientStatus'
import type { FeedItem, FeedKind } from '../pages/trainer/trainerOverview'

export function StatusBadges({ status, improving }: { status: ClientStatus; improving?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>
      {improving && <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${IMPROVING_STYLE}`}>Improving</span>}
    </span>
  )
}

export function ClientInitials({ name, url, size = 'size-10' }: { name: string; url?: string | null; size?: string }) {
  return url ? (
    <img src={url} alt="" className={`${size} shrink-0 rounded-full object-cover`} />
  ) : (
    <div className={`${size} grid shrink-0 place-items-center rounded-full bg-[#d4f4f9] text-xs font-semibold text-[#0e7490]`}>{getInitials(name)}</div>
  )
}

export function SectionCard({ title, subtitle, action, children, id }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="card scroll-mt-24 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#0f2a3a]">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-[#64748b]">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  )
}

const ATTENTION_ICON: Record<AttentionItem['reason'], { icon: typeof Target; cls: string }> = {
  training: { icon: TrendingDown, cls: 'bg-[#fde3e6] text-[#f3263a]' },
  checkin_review: { icon: ClipboardCheck, cls: 'bg-[#fff1d6] text-[#b45309]' },
  goal_review: { icon: Target, cls: 'bg-[#e0f2fb] text-[#1787c4]' },
  new_pb: { icon: Trophy, cls: 'bg-[#d6f0e3] text-[#075a38]' },
  programme: { icon: Flag, cls: 'bg-[#fff4d6] text-[#a16207]' },
}

const NUDGE: Record<AttentionItem['reason'], NudgeReason> = {
  training: 'missed_workout',
  checkin_review: 'checkin_flag',
  goal_review: 'general',
  new_pb: 'general',
  programme: 'general',
}

export function AttentionRow({ item, showName = true }: { item: AttentionItem; showName?: boolean }) {
  const { profile } = useAuth()
  const { icon: Icon, cls } = ATTENTION_ICON[item.reason]
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[#e3eff6] pr-2 transition hover:bg-[#eef7fc]">
      <Link to={item.to} className="flex min-w-0 flex-1 items-center gap-3 p-3">
        <div className={`grid size-9 shrink-0 place-items-center rounded-full ${cls}`}><Icon className="size-4" /></div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[#1e293b]">{showName ? item.clientName : item.title}</p>
          {showName && <p className="text-xs font-semibold text-[#475569]">{item.title}</p>}
          <p className="line-clamp-2 text-xs text-[#64748b]">{item.details}</p>
        </div>
        <span className="hidden shrink-0 text-xs font-semibold text-[#1787c4] sm:block">{item.cta}</span>
        <ChevronRight className="size-4 shrink-0 text-[#94a3b8]" />
      </Link>
      {item.reason === 'training' && (
        <a
          href={whatsappLink(item.phone, nudgeMessage(NUDGE[item.reason], item.clientName, profile?.full_name || ''))}
          target="_blank"
          rel="noreferrer"
          aria-label={`Message ${item.clientName} on WhatsApp`}
          title="Nudge on WhatsApp"
          className="grid size-9 shrink-0 place-items-center rounded-xl border border-[#d9e9f2] bg-white text-[#1787c4] hover:bg-[#e0f2fb]"
        >
          <MessageCircle className="size-4" />
        </a>
      )}
    </div>
  )
}

const FEED_ICON: Record<FeedKind, { icon: typeof Target; cls: string }> = {
  workout: { icon: Dumbbell, cls: 'bg-[#d6f0e3] text-[#075a38]' },
  pb: { icon: Trophy, cls: 'bg-[#fff1d6] text-[#b45309]' },
  checkin: { icon: ClipboardCheck, cls: 'bg-[#e0f2fb] text-[#1787c4]' },
  measurement: { icon: Ruler, cls: 'bg-[#dff2fc] text-[#1787c4]' },
  photo: { icon: Camera, cls: 'bg-[#d4f4f9] text-[#0e7490]' },
  feedback: { icon: MessageSquareText, cls: 'bg-[#f1f5f9] text-[#475569]' },
  joined: { icon: UserPlus, cls: 'bg-[#d6f0e3] text-[#075a38]' },
}

export function FeedRow({ item, showName = true }: { item: FeedItem; showName?: boolean }) {
  const { icon: Icon, cls } = FEED_ICON[item.kind]
  return (
    <Link to={item.to} className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-[#eef7fc]">
      <div className={`grid size-9 shrink-0 place-items-center rounded-full ${cls}`}><Icon className="size-4" /></div>
      <div className="min-w-0 flex-1">
        {showName && (
          <p className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-semibold text-[#1e293b]">{item.clientName}</span>
            <span className="shrink-0 text-[11px] text-[#94a3b8]">{formatRelative(item.at)}</span>
          </p>
        )}
        <p className="line-clamp-2 text-xs text-[#475569]">
          {item.title}
          {item.detail && <span className="text-[#64748b]"> · {item.detail}</span>}
        </p>
        {!showName && <p className="text-[11px] text-[#94a3b8]">{formatRelative(item.at)}</p>}
      </div>
      <ChevronRight className="size-4 shrink-0 text-[#cbd5e1]" />
    </Link>
  )
}

export function ExpandableList<T>({ items, initial, render, noun = 'more' }: { items: T[]; initial: number; render: (item: T) => ReactNode; noun?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {(open ? items : items.slice(0, initial)).map(render)}
      {items.length > initial && (
        <button onClick={() => setOpen((v) => !v)} className="w-full py-2 text-xs font-semibold text-[#1787c4] hover:underline">
          {open ? 'Show fewer' : `Show ${items.length - initial} ${noun}`}
        </button>
      )}
    </>
  )
}
