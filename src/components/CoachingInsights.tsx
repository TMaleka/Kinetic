import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Lightbulb } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Spinner } from './ui'
import { addDays, toLocalISO } from '../lib/queries'
import { coachingInsights, fetchSessionsWithLogs, type ClientStatus, type Insight } from '../lib/progress'

type ClientInsight = { id: string; name: string; status: ClientStatus; insights: Insight[] }

const STATUS_LABEL: Record<ClientStatus, string> = {
  behind: 'Falling behind',
  improving: 'Improving',
  on_track: 'On track',
  no_plan: 'No workouts scheduled',
}
const STATUS_STYLE: Record<ClientStatus, string> = {
  behind: 'bg-[#fde3e6] text-[#f3263a]',
  improving: 'bg-[#d6f0e3] text-[#075a38]',
  on_track: 'bg-[#e0f2fb] text-[#1787c4]',
  no_plan: 'bg-[#f1f5f9] text-[#64748b]',
}
const ORDER: ClientStatus[] = ['behind', 'improving', 'no_plan', 'on_track']

export function CoachingInsights({ trainerId }: { trainerId: string }) {
  const [clients, setClients] = useState<ClientInsight[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<ClientStatus | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { data: links } = await supabase
          .from('trainer_client_links')
          .select('client_id, client:profiles!client_id(full_name)')
          .eq('trainer_id', trainerId)
          .eq('status', 'active')
        const ids = (links || []).map((l: any) => l.client_id as string)
        if (ids.length === 0) {
          if (!cancelled) setClients([])
          return
        }
        const since = toLocalISO(addDays(new Date(), -42))
        const [sessions, measurements, metrics] = await Promise.all([
          fetchSessionsWithLogs(ids, since),
          supabase.from('measurements').select('client_id, logged_at').in('client_id', ids).order('logged_at', { ascending: false }),
          supabase.from('goal_metrics').select('client_id, logged_at').in('client_id', ids).order('logged_at', { ascending: false }),
        ])
        const lastLog = new Map<string, string>()
        for (const row of [...(measurements.data || []), ...(metrics.data || [])] as { client_id: string; logged_at: string }[]) {
          const prev = lastLog.get(row.client_id)
          if (!prev || row.logged_at > prev) lastLog.set(row.client_id, row.logged_at)
        }
        const result = (links || []).map((l: any) => {
          const own = sessions.filter((s) => s.client_id === l.client_id)
          const { status, insights } = coachingInsights(own, lastLog.get(l.client_id) ?? null)
          return {
            id: l.client_id,
            name: l.client?.full_name || 'Client',
            status,
            insights,
          } as ClientInsight
        })
        result.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.name.localeCompare(b.name))
        if (!cancelled) setClients(result)
      } catch (err) {
        console.error('Failed to load coaching insights', err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [trainerId])

  const count = (s: ClientStatus) => clients.filter((c) => c.status === s).length
  const shown = clients.filter((c) => (filter ? c.status === filter : c.insights.length > 0)).slice(0, 8)

  return (
    <section className="card p-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-[#0f2a3a]">
            <Lightbulb className="size-5 text-[#28A9E8]" /> Coaching insights
          </h2>
          <p className="mt-1 text-xs text-[#64748b]">Based on the last 6 weeks of logged workouts and measurements.</p>
        </div>
      </div>

      {loading ? (
        <div className="grid place-items-center py-8"><Spinner /></div>
      ) : clients.length === 0 ? (
        <p className="mt-4 text-sm text-[#64748b]">Insights appear once you have active clients logging workouts.</p>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button onClick={() => setFilter(null)} className={`rounded-xl border p-3 text-left ${filter === null ? 'border-[#28A9E8] bg-[#eef7fc]' : 'border-[#e3eff6]'}`}>
              <p className="font-display text-2xl font-semibold text-[#0f2a3a]">{clients.length}</p>
              <p className="text-xs text-[#64748b]">Active clients</p>
            </button>
            {(['on_track', 'behind', 'improving'] as ClientStatus[]).map((s) => (
              <button
                key={s}
                onClick={() => setFilter(filter === s ? null : s)}
                className={`rounded-xl border p-3 text-left ${filter === s ? 'border-[#28A9E8] bg-[#eef7fc]' : 'border-[#e3eff6]'}`}
              >
                <p className={`font-display text-2xl font-semibold ${s === 'behind' ? 'text-[#f3263a]' : s === 'improving' ? 'text-[#075a38]' : 'text-[#1787c4]'}`}>
                  {count(s)}
                </p>
                <p className="text-xs text-[#64748b]">{s === 'improving' ? 'Improving performance' : STATUS_LABEL[s]}</p>
              </button>
            ))}
          </div>

          <div className="mt-5 space-y-2">
            {shown.length === 0 ? (
              <p className="text-sm text-[#64748b]">{filter ? 'No clients in this group.' : 'Nothing to flag. Everyone is training as planned.'}</p>
            ) : (
              shown.map((c) => (
                <Link
                  key={c.id}
                  to={`/trainer/clients/${c.id}`}
                  className="flex flex-col gap-2 rounded-xl border border-[#e3eff6] p-3 transition hover:bg-[#eef7fc] sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-2 sm:w-48 sm:shrink-0">
                    <p className="font-semibold text-[#0f2a3a]">{c.name}</p>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_STYLE[c.status]}`}>{STATUS_LABEL[c.status]}</span>
                  </div>
                  <ul className="flex-1 space-y-0.5 text-xs text-[#475569]">
                    {c.insights.length === 0 ? (
                      <li>Training as planned.</li>
                    ) : (
                      c.insights.slice(0, 3).map((i) => (
                        <li key={i.text} className="flex gap-2">
                          <span className={i.tone === 'behind' ? 'text-[#f3263a]' : i.tone === 'improving' ? 'text-[#075a38]' : 'text-[#1787c4]'}>●</span>
                          {i.text}
                        </li>
                      ))
                    )}
                  </ul>
                  <ArrowUpRight className="hidden size-4 text-[#94a3b8] sm:block" />
                </Link>
              ))
            )}
          </div>
        </>
      )}
    </section>
  )
}
