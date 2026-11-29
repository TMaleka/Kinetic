import { useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { createNotification } from '../lib/notifications'
import { formatRelative } from '../lib/queries'
import { formatSet, topSet, type SetLog } from '../lib/progress'

type FeedbackSession = {
  id: string
  client_id: string
  title: string
  feeling: number | null
  trainer_feedback: string | null
  feedback_at: string | null
  session_logs?: SetLog[]
}

function exerciseSummary(logs: SetLog[]) {
  const byName = new Map<string, SetLog[]>()
  for (const l of logs) {
    if (!l.completed) continue
    const name = l.exercise_name.trim()
    byName.set(name, [...(byName.get(name) || []), l])
  }
  return [...byName].map(([name, sets]) => {
    const top = topSet(sets)
    return `${name}: ${sets.length} set${sets.length === 1 ? '' : 's'}${top ? `, top ${formatSet(top)}` : ''}`
  })
}

export function WorkoutFeedback({ session, onSaved }: { session: FeedbackSession; onSaved: () => void }) {
  const { profile } = useAuth()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(session.trainer_feedback || '')
  const [saving, setSaving] = useState(false)
  const summary = exerciseSummary(session.session_logs || [])

  const save = async () => {
    if (!profile) return
    setSaving(true)
    try {
      const { error } = await supabase.rpc('give_workout_feedback', { p_session_id: session.id, p_feedback: text })
      if (error) throw error
      if (text.trim()) {
        await createNotification(
          session.client_id,
          'workout_feedback',
          'Feedback on your workout',
          `${profile.full_name || 'Your trainer'} on "${session.title}": ${text.trim().slice(0, 140)}`,
          { session_id: session.id },
        )
      }
      setEditing(false)
      onSaved()
    } catch (err) {
      alert(`Failed to save feedback: ${(err as { message?: string })?.message || 'Unknown error'}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-3 border-t border-[#e3eff6] pt-3 text-sm">
      {summary.length > 0 && (
        <ul className="mb-3 space-y-0.5 text-xs text-[#64748b]">
          {summary.map((line) => <li key={line}>{line}</li>)}
          {session.feeling ? <li>Felt: <span className="text-[#1787c4]">{'★'.repeat(session.feeling)}</span></li> : null}
        </ul>
      )}
      {editing ? (
        <div className="space-y-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={2000}
            rows={3}
            autoFocus
            placeholder="e.g. Great depth on the squats. Add 2.5 kg next week."
            className="input"
          />
          <div className="flex gap-2">
            <button onClick={() => { setEditing(false); setText(session.trainer_feedback || '') }} disabled={saving} className="btn-secondary flex-1">Cancel</button>
            <button onClick={save} disabled={saving || (!text.trim() && !session.trainer_feedback)} className="btn-primary flex-1">
              {saving ? 'Saving...' : 'Send feedback'}
            </button>
          </div>
        </div>
      ) : session.trainer_feedback ? (
        <div className="rounded-xl bg-[#eef7fc] p-3">
          <p className="whitespace-pre-line text-[#0f2a3a]">{session.trainer_feedback}</p>
          <div className="mt-1 flex items-center justify-between text-xs text-[#64748b]">
            <span>{session.feedback_at ? `Sent ${formatRelative(session.feedback_at)}` : 'Sent'}</span>
            <button onClick={() => setEditing(true)} className="font-semibold text-[#1787c4] hover:underline">Edit</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setEditing(true)} className="flex items-center gap-2 text-xs font-semibold text-[#1787c4] hover:underline">
          <MessageCircle className="size-4" />Give feedback
        </button>
      )}
    </div>
  )
}
