import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Lightbulb } from 'lucide-react'
import type { ClientSnapshot } from '../lib/clientStatus'
import { StatusBadges } from './TrainerUI'

type Filter = 'all' | 'attention' | 'on_track' | 'improving'

const ORDER = { attention: 0, no_plan: 1, on_track: 2 }

export function CoachingInsights({ clients }: { clients: ClientSnapshot[] }) {
  const [filter, setFilter] = useState<Filter | null>(null)
  const sorted = [...clients].sort((a, b) => ORDER[a.status] - ORDER[b.status] || Number(b.improving) - Number(a.improving) || a.name.localeCompare(b.name))
  const match = (c: ClientSnapshot, f: Filter) => (f === 'all' ? true : f === 'improving' ? c.improving : c.status === f)
  const shown = sorted.filter((c) => (filter ? match(c, filter) : c.insights.length > 0)).slice(0, 8)
  const tiles: { id: Filter; label: string; n: number; cls: string }[] = [
    { id: 'all', label: 'Active clients', n: clients.length, cls: 'text-[#0f2a3a]' },
    { id: 'on_track', label: 'On track', n: clients.filter((c) => c.status === 'on_track').length, cls: 'text-[#075a38]' },
    { id: 'attention', label: 'Needs attention', n: clients.filter((c) => c.status === 'attention').length, cls: 'text-[#f3263a]' },
    { id: 'improving', label: 'Improving', n: clients.filter((c) => c.improving).length, cls: 'text-[#1787c4]' },
  ]

  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-[#0f2a3a]">
        <Lightbulb className="size-5 text-[#28A9E8]" /> Coaching insights
      </h2>
      <p className="mt-0.5 text-xs text-[#64748b]">Based on the last 6 weeks of logged workouts and measurements.</p>

      {clients.length === 0 ? (
        <p className="mt-4 text-sm text-[#64748b]">Insights appear once you have active clients logging workouts.</p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {tiles.map((t) => (
              <button
                key={t.id}
                onClick={() => setFilter(filter === t.id ? null : t.id)}
                className={`rounded-xl border p-3 text-left ${filter === t.id ? 'border-[#28A9E8] bg-[#eef7fc]' : 'border-[#e3eff6]'}`}
              >
                <p className={`font-display text-2xl font-semibold ${t.cls}`}>{t.n}</p>
                <p className="text-xs text-[#64748b]">{t.label}</p>
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-2">
            {shown.length === 0 ? (
              <p className="text-sm text-[#64748b]">{filter ? 'No clients in this group.' : 'Nothing to flag. Everyone is training as planned.'}</p>
            ) : (
              shown.map((c) => (
                <Link
                  key={c.id}
                  to={`/trainer/clients/${c.id}`}
                  className="flex flex-col gap-2 rounded-xl border border-[#e3eff6] p-3 transition hover:bg-[#eef7fc] sm:flex-row sm:items-center"
                >
                  <div className="flex flex-wrap items-center gap-2 sm:w-56 sm:shrink-0">
                    <p className="font-semibold text-[#0f2a3a]">{c.name}</p>
                    <StatusBadges status={c.status} improving={c.improving} />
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
