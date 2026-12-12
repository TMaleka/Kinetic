import { useState } from 'react'
import { Flag } from 'lucide-react'
import { SectionCard } from './TrainerUI'
import {
  PROGRAMME_STATUS_LABEL,
  PROGRAMME_STATUS_STYLE,
  formatValue,
  recordMilestoneActual,
  setStatusOverride,
  type MilestoneState,
  type MilestoneView,
  type ProgrammeStatus,
  type ProgrammeView,
} from '../lib/programme'

const STATE_LABEL: Record<MilestoneState, [string, string]> = {
  met: ['Met', 'bg-[#dcf3e7] text-[#075a38]'],
  early: ['Met early', 'bg-[#e0f3fc] text-[#1787c4]'],
  close: ['Just short', 'bg-[#fff4d6] text-[#a16207]'],
  missed: ['Missed', 'bg-[#fde3e6] text-[#f3263a]'],
  upcoming: ['Upcoming', 'bg-[#f1f5f9] text-[#64748b]'],
}

const shortDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })

export function ProgrammeStatusBadge({ p }: { p: Pick<ProgrammeView, 'status' | 'overridden'> }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${PROGRAMME_STATUS_STYLE[p.status]}`}>
      {PROGRAMME_STATUS_LABEL[p.status]}{p.overridden ? ' · set by trainer' : ''}
    </span>
  )
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-xl bg-[#f3f8fb] px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748b]">{label}</p>
      <p className="font-display text-lg font-semibold text-[#0f2a3a]">{value}</p>
      {detail && <p className="text-[10px] text-[#94a3b8]">{detail}</p>}
    </div>
  )
}

export function ProgrammeStats({ p, goalPct }: { p: ProgrammeView; goalPct?: number | null }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Stat label="Week" value={p.started ? `${p.week} of ${p.weeks}` : 'Not started'} detail={p.phase?.name} />
      <Stat label="Programme" value={`${p.completionPct}%`} detail={`${p.completedWorkouts} of ${p.totalWorkouts} workouts`} />
      <Stat label="Goal progress" value={goalPct !== null && goalPct !== undefined ? `${goalPct}%` : '—'} detail="from goal measurements" />
      <Stat label="This week" value={p.thisWeek.planned ? `${p.thisWeek.done}/${p.thisWeek.planned}` : '—'} detail={p.adherence.percent !== null ? `${p.adherence.percent}% adherence` : undefined} />
    </div>
  )
}

export function PhaseBar({ p }: { p: ProgrammeView }) {
  const phases = (p.plan.phases || []) as { name: string; from: number; to: number }[]
  if (!phases.length) return null
  const pos = p.started ? ((p.week - 0.5) / p.weeks) * 100 : 0
  return (
    <div className="mt-3">
      <div className="relative flex h-6 overflow-hidden rounded-lg text-[10px] font-semibold">
        {phases.map((ph, i) => (
          <div
            key={i}
            className={`flex items-center justify-center truncate px-1 ${p.phase?.name === ph.name ? 'bg-[#075a38] text-white' : 'bg-[#e0f3fc] text-[#1787c4]'} ${i ? 'border-l border-white' : ''}`}
            style={{ width: `${((ph.to - ph.from + 1) / p.weeks) * 100}%` }}
            title={`Weeks ${ph.from}–${ph.to}`}
          >
            {ph.name}
          </div>
        ))}
      </div>
      {p.started && <div className="relative h-2"><span className="absolute -top-0.5 size-0 -translate-x-1/2 border-x-4 border-b-[6px] border-x-transparent border-b-[#f3263a]" style={{ left: `${pos}%` }} /></div>}
    </div>
  )
}

function MilestoneRow({ m, editable, onChange }: { m: MilestoneView; editable?: boolean; onChange?: () => void }) {
  const [value, setValue] = useState(m.actual?.toString() ?? '')
  const [saving, setSaving] = useState(false)
  const [label, cls] = STATE_LABEL[m.state]
  const save = async () => {
    const next = value === '' ? null : Number(value)
    if (!m.id || next === (m.actual ?? null)) return
    setSaving(true)
    try {
      await recordMilestoneActual(m.id, next)
      onChange?.()
    } catch (err: any) {
      alert(`Could not save result: ${err?.message || 'Unknown error'}`)
    } finally {
      setSaving(false)
    }
  }
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#1e293b]">Week {m.week}: {m.title}</p>
          <p className="text-xs text-[#64748b]">
            Planned {formatValue(m.target, m.unit)} · {m.state === 'upcoming' ? 'Now' : 'Actual'} {formatValue(m.value, m.unit)} · {shortDate(m.dueDate)}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${cls}`}>{label}</span>
      </div>
      {editable && m.measure === 'manual' && m.id && (
        <div className="mt-2 flex gap-2">
          <input type="number" step="any" value={value} onChange={(e) => setValue(e.target.value)} placeholder={`Result${m.unit ? ` (${m.unit})` : ''}`} className="input py-1.5 text-sm" />
          <button onClick={save} disabled={saving} className="btn-secondary px-3 py-1.5 text-xs">{saving ? 'Saving…' : 'Save result'}</button>
        </div>
      )}
    </li>
  )
}

export function MilestoneList({ p, editable, onChange, limit }: { p: ProgrammeView; editable?: boolean; onChange?: () => void; limit?: number }) {
  if (!p.milestones.length) return <p className="rounded-xl bg-[#eef7fc] p-4 text-sm text-[#64748b]">No milestones yet. Add them in the plan builder.</p>
  const items = limit ? p.milestones.filter((m) => m.state !== 'upcoming').slice(-limit) : p.milestones
  return <ul className="divide-y divide-[#e3eff6]">{items.map((m) => <MilestoneRow key={m.id || `${m.week}:${m.title}`} m={m} editable={editable} onChange={onChange} />)}</ul>
}

export function TrainerProgrammeCard({ p, goalPct, onChange }: { p: ProgrammeView; goalPct?: number | null; onChange: () => void }) {
  const [editing, setEditing] = useState(false)
  const [status, setStatus] = useState<ProgrammeStatus>(p.status)
  const [reason, setReason] = useState(p.overrideReason || '')
  const [saving, setSaving] = useState(false)
  const save = async (next: ProgrammeStatus | null) => {
    setSaving(true)
    try {
      await setStatusOverride(p.plan.id, next, next ? reason.trim() || null : null)
      setEditing(false)
      onChange()
    } catch (err: any) {
      alert(`Could not save status: ${err?.message || 'Unknown error'}`)
    } finally {
      setSaving(false)
    }
  }
  return (
    <SectionCard title="Goal progress" subtitle={p.plan.title} action={<ProgrammeStatusBadge p={p} />}>
      <ProgrammeStats p={p} goalPct={goalPct} />
      <PhaseBar p={p} />
      <ul className="mt-3 space-y-1 text-xs text-[#475569]">
        {p.overridden && <li className="flex gap-2"><span className="text-[#1787c4]">●</span>Your note: {p.overrideReason || 'No reason given'} (calculated: {PROGRAMME_STATUS_LABEL[p.computed]})</li>}
        {p.reasons.map((r) => (
          <li key={r} className="flex gap-2"><span className={p.computed === 'behind' ? 'text-[#f3263a]' : p.computed === 'at_risk' ? 'text-[#a16207]' : 'text-[#075a38]'}>●</span>{r}</li>
        ))}
      </ul>
      <p className="mt-3 rounded-xl bg-[#eef7fc] p-3 text-xs text-[#334155]">{p.insight}</p>
      {editing ? (
        <div className="mt-3 space-y-2">
          <select value={status} onChange={(e) => setStatus(e.target.value as ProgrammeStatus)} className="input py-2 text-sm">
            {(Object.keys(PROGRAMME_STATUS_LABEL) as ProgrammeStatus[]).map((s) => <option key={s} value={s}>{PROGRAMME_STATUS_LABEL[s]}</option>)}
          </select>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="Reason, e.g. Recovering from a minor injury; planned reduced volume" className="input resize-none text-sm" />
          <div className="flex gap-2">
            <button onClick={() => setEditing(false)} className="btn-secondary flex-1 py-2 text-xs" disabled={saving}>Cancel</button>
            <button onClick={() => save(status)} className="btn-primary flex-1 py-2 text-xs" disabled={saving || !reason.trim()}>Save status</button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          <button onClick={() => setEditing(true)} className="btn-secondary flex-1 py-2 text-xs"><Flag className="size-3.5" />Change status</button>
          {p.overridden && <button onClick={() => save(null)} className="btn-secondary flex-1 py-2 text-xs" disabled={saving}>Use calculated status</button>}
        </div>
      )}
    </SectionCard>
  )
}

export function ClientProgrammeCard({ p, goalPct }: { p: ProgrammeView; goalPct?: number | null }) {
  const latest = p.milestones.filter((m) => m.state !== 'upcoming').slice(-2)
  return (
    <SectionCard title="Your programme" subtitle={`${p.plan.title} · ${p.weeks} weeks`} action={<ProgrammeStatusBadge p={{ status: p.status, overridden: false }} />}>
      <ProgrammeStats p={p} goalPct={goalPct} />
      <PhaseBar p={p} />
      {latest.length > 0 && (
        <div className="mt-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748b]">Latest milestones</p>
          <ul className="divide-y divide-[#e3eff6]">{latest.map((m) => <MilestoneRow key={m.id || m.title} m={m} />)}</ul>
        </div>
      )}
      {p.nextMilestone && (
        <div className="mt-3 rounded-xl bg-[#d6f0e3] p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#075a38]">Next milestone · {shortDate(p.nextMilestone.dueDate)}</p>
          <p className="text-sm font-semibold text-[#0f2a3a]">Week {p.nextMilestone.week}: {p.nextMilestone.title}</p>
        </div>
      )}
    </SectionCard>
  )
}
