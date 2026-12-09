import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Dumbbell, User, Users, Calendar, Trash2, LayoutTemplate } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { Spinner, Hint } from '../../components/ui'
import { todayISO } from '../../lib/queries'

export function WorkoutPlans() {
  const { profile } = useAuth()
  const [plans, setPlans] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (profile) loadPlans()
  }, [profile])

  const loadPlans = async () => {
    if (!profile) return
    try {
      const { data } = await supabase
        .from('workout_plans')
        .select(`
          *,
          client:profiles!client_id(full_name),
          days:plan_days(id)
        `)
        .eq('trainer_id', profile.id)
        .order('created_at', { ascending: false })

      const rows = data || []
      const dayToPlan = new Map<string, string>()
      rows.forEach((p: any) => (p.days || []).forEach((d: any) => dayToPlan.set(d.id, p.id)))
      const clientsByPlan = new Map<string, Set<string>>()
      rows.forEach((p: any) => p.client_id && clientsByPlan.set(p.id, new Set([p.client_id])))
      if (dayToPlan.size) {
        const { data: upcoming } = await supabase
          .from('workout_sessions')
          .select('client_id, plan_day_id')
          .eq('trainer_id', profile.id)
          .in('plan_day_id', [...dayToPlan.keys()])
          .gte('scheduled_date', todayISO())
        for (const s of upcoming || []) {
          const planId = dayToPlan.get(s.plan_day_id)
          if (!planId) continue
          if (!clientsByPlan.has(planId)) clientsByPlan.set(planId, new Set())
          clientsByPlan.get(planId)!.add(s.client_id)
        }
      }
      setPlans(rows.map((p: any) => ({ ...p, dayCount: (p.days || []).length, clientCount: clientsByPlan.get(p.id)?.size ?? 0 })))
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (planId: string) => {
    if (!confirm('Delete this plan? This cannot be undone.')) return
    const { error } = await supabase.from('workout_plans').delete().eq('id', planId)
    if (error) alert(`Failed to delete plan: ${error.message}`)
    loadPlans()
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Spinner size={40} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[.14em] text-[#1787c4]">Your programmes</p>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-[#0f2a3a]">Workout plans</h1>
          <p className="mt-2 text-sm text-[#64748b]">Build plans, assign them to clients or keep them as templates.</p>
        </div>
        <Link
          to="/trainer/plans/new"
          className="flex w-fit items-center gap-2 rounded-xl bg-[#f3263a] px-4 py-3 text-xs font-semibold text-white"
        >
          <Plus className="size-4" />Create plan
        </Link>
      </div>

      {plans.length ? (
        [
          { title: 'Client programmes', subtitle: 'Plans assigned to a client', list: plans.filter((p) => p.client_id) },
          { title: 'Templates', subtitle: 'Reusable plans you can assign from a client\'s page', list: plans.filter((p) => !p.client_id) },
        ]
          .filter((g) => g.list.length)
          .map((g) => (
            <section key={g.title}>
              <h2 className="font-display text-lg font-semibold text-[#0f2a3a]">{g.title} <span className="text-sm font-normal text-[#94a3b8]">{g.list.length}</span></h2>
              <p className="text-xs text-[#64748b]">{g.subtitle}</p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {g.list.map((plan) => (
                  <Link key={plan.id} to={`/trainer/plans/${plan.id}/edit`} className="card flex items-start gap-3 p-4 transition hover:bg-[#f5fafd]">
                    <div className={`grid size-10 shrink-0 place-items-center rounded-xl ${plan.client_id ? 'bg-[#d6f0e3] text-[#075a38]' : 'bg-[#e0f2fb] text-[#1787c4]'}`}>
                      {plan.client_id ? <Dumbbell className="size-4" /> : <LayoutTemplate className="size-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-semibold text-[#0f2a3a]">{plan.title}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${plan.client_id ? 'bg-[#d6f0e3] text-[#075a38]' : 'bg-[#e0f2fb] text-[#1787c4]'}`}>
                          {plan.client_id ? 'Active programme' : 'Template'}
                        </span>
                        {plan.status !== 'active' && <span className="shrink-0 rounded-full bg-[#f1f5f9] px-2 py-0.5 text-[10px] font-semibold capitalize text-[#64748b]">{plan.status}</span>}
                      </div>
                      {plan.description && <p className="mt-0.5 line-clamp-2 text-xs text-[#64748b]">{plan.description}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#64748b]">
                        <span className="flex items-center gap-1"><Calendar className="size-3" />{plan.dayCount} {plan.dayCount === 1 ? 'day' : 'days'}</span>
                        <span className="flex items-center gap-1">
                          <Users className="size-3" />
                          {plan.clientCount} {plan.clientCount === 1 ? 'client' : 'clients'} assigned
                        </span>
                        {plan.client && <span className="flex items-center gap-1"><User className="size-3" />{plan.client.full_name}</span>}
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        handleDelete(plan.id)
                      }}
                      aria-label="Delete plan"
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-[#f3263a] hover:bg-[#fde3e6]"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </Link>
                ))}
              </div>
            </section>
          ))
      ) : (
        <Hint
          title="Build your first plan"
          icon={<Dumbbell className="size-5" />}
          action={<Link to="/trainer/plans/new" className="btn-primary">Create plan</Link>}
        >
          Add training days and exercises, then pick a client and keep <b>“Schedule sessions automatically”</b> ticked so the workouts show up in their app. No client yet? Save it as a template and assign it later from the client's page.
        </Hint>
      )}
    </div>
  )
}
