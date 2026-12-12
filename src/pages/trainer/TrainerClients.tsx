import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus, Search, UserPlus, ChevronRight, Mail, Copy, Check } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { Spinner, Hint } from '../../components/ui'
import { createInvitation, fetchTrainerInvitations, cancelInvitation, sendInvitationEmail } from '../../lib/queries'
import { dayLabel, type ClientStatus } from '../../lib/clientStatus'
import { ClientInitials, StatusBadges } from '../../components/TrainerUI'
import { ProgrammeStatusBadge } from '../../components/GoalProgramme'
import { useTrainerOverview } from './trainerOverview'

type Filter = 'all' | ClientStatus | 'improving'

export function TrainerClients() {
  const { profile } = useAuth()
  const o = useTrainerOverview()
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [showAdd, setShowAdd] = useState(searchParams.get('invite') === '1')
  const [clientEmail, setClientEmail] = useState('')
  const [clientGoals, setClientGoals] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState('')
  const [invitations, setInvitations] = useState<any[]>([])
  const [copiedCode, setCopiedCode] = useState<string | null>(null)
  const [sendingEmail, setSendingEmail] = useState<string | null>(null)
  const [inviteNotice, setInviteNotice] = useState('')

  useEffect(() => {
    if (profile) loadInvitations()
  }, [profile])

  useEffect(() => {
    if (searchParams.get('invite') === '1') {
      setShowAdd(true)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams])

  const loadInvitations = async () => {
    if (!profile) return
    try {
      const data = await fetchTrainerInvitations(profile.id)
      setInvitations(data || [])
    } catch (err) {
      console.error(err)
    }
  }

  const handleSendInvitation = async () => {
    setAddError('')
    setAdding(true)
    try {
      if (!clientEmail || !clientEmail.includes('@')) {
        setAddError('Please enter a valid email address')
        setAdding(false)
        return
      }

      const result = await createInvitation(profile!.id, clientEmail)
      
      if (!result.success) {
        setAddError(result.message || 'Failed to send invitation')
        setAdding(false)
        return
      }

      const invitedEmail = clientEmail.trim()
      setShowAdd(false)
      setClientEmail('')
      setClientGoals('')
      setAddError('')
      loadInvitations()

      if (result.invitationId) {
        const emailResult = await sendInvitationEmail(result.invitationId)
        setInviteNotice(
          emailResult.success
            ? `Invitation emailed to ${invitedEmail}.`
            : `Invitation created, but the email could not be sent (${emailResult.message}). Copy the code below and share it yourself.`,
        )
      }
    } catch (err) {
      console.error('Invitation error:', err)
      setAddError(err instanceof Error ? err.message : 'Failed to send invitation')
    } finally {
      setAdding(false)
    }
  }

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
    } catch {
      window.prompt('Copy this invite code:', code)
      return
    }
    setCopiedCode(code)
    setTimeout(() => setCopiedCode(null), 2000)
  }

  const handleResendEmail = async (invitation: { id: string; email: string }) => {
    setSendingEmail(invitation.id)
    const result = await sendInvitationEmail(invitation.id)
    setSendingEmail(null)
    setInviteNotice(
      result.success
        ? `Invitation emailed to ${invitation.email}.`
        : `Could not email ${invitation.email}: ${result.message}`,
    )
  }

  const handleCancelInvitation = async (invitationId: string) => {
    if (!confirm('Cancel this invitation?')) return
    try {
      await cancelInvitation(invitationId)
      loadInvitations()
    } catch (err: any) {
      console.error(err)
      alert(`Failed to cancel invitation: ${err?.message || 'Unknown error'}`)
    }
  }

  const clients = o.clients
  const filtered = clients.filter((c) => {
    const matchesSearch = c.name.toLowerCase().includes(search.toLowerCase())
    const matchesFilter = filter === 'all' || (filter === 'improving' ? c.improving : c.status === filter)
    return matchesSearch && matchesFilter
  })

  if (o.loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Spinner size={40} />
      </div>
    )
  }

  const filters: { id: Filter; label: string; n: number }[] = [
    { id: 'all', label: 'All', n: clients.length },
    { id: 'attention', label: 'Needs attention', n: o.counts.attention },
    { id: 'on_track', label: 'On track', n: o.counts.onTrack },
    { id: 'improving', label: 'Improving', n: o.counts.improving },
    { id: 'no_plan', label: 'No workouts', n: o.counts.noPlan },
  ]

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[.14em] text-[#1787c4]">Your people</p>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-[#0f2a3a]">Clients</h1>
          <p className="mt-2 text-sm text-[#64748b]">{clients.length} {clients.length === 1 ? 'person' : 'people'} in your coaching practice.</p>
        </div>
        <button onClick={() => setShowAdd(true)} className="flex w-fit items-center gap-2 rounded-xl bg-[#f3263a] px-4 py-3 text-xs font-semibold text-white">
          <Plus className="size-4" />Invite client
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#94a3b8]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clients..."
            className="input pl-10"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                filter === f.id
                  ? 'border-[#28a9e8] bg-[#28a9e8] text-white'
                  : 'border-[#d9e9f2] bg-white text-[#64748b] hover:bg-[#eef7fc]'
              }`}
            >
              {f.label} <span className="opacity-70">{f.n}</span>
            </button>
          ))}
        </div>
      </div>
      {inviteNotice && (
        <div className="flex items-start justify-between gap-4 rounded-xl bg-[#d6f0e3] px-4 py-3 text-sm text-[#075a38]">
          <span>{inviteNotice}</span>
          <button onClick={() => setInviteNotice('')} className="text-xs font-semibold">Dismiss</button>
        </div>
      )}

      {/* Pending Invitations */}
      {invitations.filter((i) => i.status === 'pending').length > 0 && (
        <section className="card p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0f2a3a]">Pending invitations</h2>
              <p className="mt-1 text-xs text-[#64748b]">They join once they sign up with this email and tap Accept on their Profile page. No email? Copy the code and send it yourself.</p>
            </div>
          </div>
          <div className="mt-6 space-y-3">
            {invitations
              .filter((i) => i.status === 'pending')
              .map((invitation) => (
                <div key={invitation.id} className="flex items-center gap-4 rounded-xl border border-[#e3eff6] p-4">
                  <div className="grid size-10 place-items-center rounded-xl bg-[#dff2fc] text-[#1787c4]">
                    <Mail className="size-4" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-[#1e293b]">{invitation.email}</p>
                    <p className="text-xs text-[#64748b]">Code: {invitation.invite_code}</p>
                  </div>
                  <button
                    onClick={() => handleCopyCode(invitation.invite_code)}
                    className="flex items-center gap-1 rounded-lg border border-[#d9e9f2] px-3 py-2 text-xs text-[#475569] hover:bg-[#eef7fc]"
                  >
                    {copiedCode === invitation.invite_code ? <Check size={14} /> : <Copy size={14} />}
                    {copiedCode === invitation.invite_code ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    onClick={() => handleResendEmail(invitation)}
                    disabled={sendingEmail === invitation.id}
                    className="flex items-center gap-1 rounded-lg border border-[#d9e9f2] px-3 py-2 text-xs text-[#475569] hover:bg-[#eef7fc]"
                  >
                    <Mail size={14} />
                    {sendingEmail === invitation.id ? 'Sending...' : 'Email'}
                  </button>
                  <button
                    onClick={() => handleCancelInvitation(invitation.id)}
                    className="text-xs text-[#64748b] hover:text-[#334155]"
                  >
                    Cancel
                  </button>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Client list */}
      {o.error && <p className="rounded-lg bg-[#fde3e6] px-4 py-3 text-sm text-[#f3263a]">{o.error}</p>}
      {filtered.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((c) => (
            <Link key={c.id} to={`/trainer/clients/${c.id}`} className="card flex flex-col gap-4 p-4 transition hover:bg-[#f5fafd]">
              <div className="flex items-start gap-3">
                <ClientInitials name={c.name} url={c.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-[#0f2a3a]">{c.name}</p>
                  <p className="truncate text-xs text-[#64748b]">
                    {c.goal ? `${c.goal.label}${c.goal.status === 'pending' ? ' · awaiting review' : ''}` : 'No goal yet'}
                  </p>
                  <div className="mt-1.5"><StatusBadges status={c.status} improving={c.improving} /></div>
                  {c.programme && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#475569]">
                      <span className="truncate">{c.programme.started ? `Week ${c.programme.week} of ${c.programme.weeks}` : 'Programme not started'}</span>
                      <ProgrammeStatusBadge p={c.programme} />
                    </p>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-[#f3f8fb] py-2">
                  <p className="font-display text-lg font-semibold text-[#0f2a3a]">{c.adherence.percent !== null ? `${c.adherence.percent}%` : '—'}</p>
                  <p className="text-[10px] text-[#64748b]">Adherence</p>
                </div>
                <div className="rounded-xl bg-[#f3f8fb] py-2">
                  <p className="font-display text-lg font-semibold text-[#0f2a3a]">{c.week.scheduled ? `${c.week.done}/${c.week.scheduled}` : '—'}</p>
                  <p className="text-[10px] text-[#64748b]">This week</p>
                </div>
                <div className="rounded-xl bg-[#f3f8fb] py-2">
                  <p className="font-display text-lg font-semibold text-[#0f2a3a]">{c.week.prs.length}</p>
                  <p className="text-[10px] text-[#64748b]">New PBs</p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-[#eef4f8] pt-3 text-[11px] text-[#64748b]">
                <span className="truncate">
                  Last workout: {c.lastWorkout ? dayLabel(c.lastWorkout) : 'None yet'} · Next: {c.nextWorkout ? dayLabel(c.nextWorkout) : 'None scheduled'}
                </span>
                <span className="flex shrink-0 items-center gap-0.5 font-semibold text-[#1787c4]">View<ChevronRight className="size-3.5" /></span>
              </div>
            </Link>
          ))}
        </div>
      ) : search || filter !== 'all' ? (
        <div className="flex items-center justify-center rounded-2xl border border-[#d9e9f2] bg-white p-12">
          <p className="text-sm text-[#64748b]">No clients match your search or filter</p>
        </div>
      ) : (
        <Hint
          title="Invite your first client"
          icon={<UserPlus className="size-5" />}
          action={<button onClick={() => setShowAdd(true)} className="btn-primary">Invite client</button>}
        >
          Tap <b>Invite client</b> and enter their email. If the invite email doesn't arrive, tap <b>Copy</b> on the invitation and send them the code. They sign up with that email and tap <b>Accept</b> on their Profile page.
        </Hint>
      )}

      {/* Add Client Modal */}
      {showAdd && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-6 z-50">
          <div className="card p-6 max-w-sm w-full">
            <h2 className="font-display text-xl font-semibold text-[#0f2a3a] mb-6">Invite client</h2>
            <div className="space-y-4">
              <div>
                <label className="label">Client's email</label>
                <input
                  type="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  placeholder="sarah@email.com"
                  className="input"
                />
                <p className="text-xs text-[#64748b] mt-2">
                  We'll email them an invite code. Once they sign up with this email, the invitation appears on their Profile page to accept.
                </p>
              </div>
              {addError && (
                <p className="text-xs text-[#f3263a]">{addError}</p>
              )}
              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => {
                    setShowAdd(false)
                    setClientEmail('')
                    setClientGoals('')
                    setAddError('')
                  }}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSendInvitation}
                  disabled={adding || !clientEmail.trim()}
                  className="btn-primary flex-1"
                >
                  {adding ? 'Sending...' : 'Send invite'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
