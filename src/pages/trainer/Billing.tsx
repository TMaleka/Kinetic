import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, CreditCard, ShieldCheck } from 'lucide-react'
import { Spinner } from '../../components/ui'
import { SectionCard } from '../../components/TrainerUI'
import { formatDate } from '../../lib/queries'
import { PAID_PLANS, PLAN_NAME, daysLeft, getBillingStatus, openManageSubscription, startCheckout, verifyPayment, type BillingStatus } from '../../lib/billing'

function statusLine(b: BillingStatus) {
  if (b.plan === 'founding') return 'Free while you help shape KineTic. Thank you.'
  if (b.plan === 'trial') {
    const d = daysLeft(b.trial_ends_at)
    return d > 0 ? `${d} day${d === 1 ? '' : 's'} left · ends ${formatDate(b.trial_ends_at!)}` : 'Your free trial has ended'
  }
  const end = b.current_period_end ? formatDate(b.current_period_end) : null
  switch (b.status) {
    case 'active': return end ? `R${b.plan === 'solo' ? 199 : 299}/month · renews ${end}` : 'Active'
    case 'non_renewing': return end ? `Cancelled · access until ${end}` : 'Cancelled'
    case 'past_due': return 'Your last payment failed. Update your card to keep access.'
    default: return 'Your subscription has ended'
  }
}

export function Billing() {
  const [params, setParams] = useSearchParams()
  const [billing, setBilling] = useState<BillingStatus | null | undefined>(undefined)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  useEffect(() => {
    const reference = params.get('reference') || params.get('trxref')
    ;(async () => {
      if (reference) {
        setParams({}, { replace: true })
        try {
          const r = await verifyPayment(reference)
          setMessage(r.status === 'success'
            ? { tone: 'ok', text: `Payment confirmed. You're on ${r.plan === 'pro' ? 'Pro' : 'Solo'}.` }
            : { tone: 'error', text: "We couldn't confirm that payment. If you were charged, it will show here within a few minutes." })
        } catch (e) {
          setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Could not confirm the payment' })
        }
      }
      setBilling(await getBillingStatus())
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key)
    setMessage(null)
    try {
      await fn()
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Something went wrong' })
    }
    setBusy(null)
  }

  if (billing === undefined) return <div className="flex justify-center py-24"><Spinner size={40} /></div>

  const paidStatus = !!billing && billing.has_subscription && ['active', 'non_renewing', 'past_due'].includes(billing.status)
  // Once access has ended (e.g. a failed renewal past its grace period) the trainer can subscribe again on any plan.
  const paidActive = paidStatus && !!billing?.has_access

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#0f2a3a]">Billing</h1>
        <p className="mt-1 text-sm text-[#64748b]">Your KineTic plan. Clients are always free.</p>
      </div>

      {message && (
        <p className={`rounded-lg px-4 py-3 text-sm ${message.tone === 'ok' ? 'bg-[#e3f4ec] text-[#075a38]' : 'bg-[#fde3e6] text-[#f3263a]'}`}>{message.text}</p>
      )}

      {!billing ? (
        <SectionCard title="Billing isn't set up yet" subtitle="Subscriptions will appear here once they're switched on.">
          <p className="text-sm text-[#475569]">You can keep using KineTic as normal.</p>
        </SectionCard>
      ) : (
        <>
          <section className="rounded-2xl bg-gradient-to-br from-[#28a9e8] to-[#0e4f78] p-5 text-white shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-white/75">Current plan</p>
            <p className="mt-1 font-display text-3xl font-bold">{PLAN_NAME[billing.plan]}</p>
            <p className="mt-1 text-sm text-white/85">{statusLine(billing)}</p>
            <div className="mt-4 flex items-end justify-between gap-3">
              <div className="rounded-2xl bg-white/10 px-3 py-3">
                <p className="font-display text-2xl font-bold">
                  {billing.active_clients}{billing.client_limit ? ` of ${billing.client_limit}` : ''}
                </p>
                <p className="mt-0.5 text-[11px] leading-tight text-white/75">active clients</p>
              </div>
              {paidStatus && (
                <button
                  onClick={() => run('manage', openManageSubscription)}
                  disabled={!!busy}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#0e4f78] disabled:opacity-60"
                >
                  {busy === 'manage' ? <Spinner size={16} /> : <CreditCard size={16} />} Manage subscription
                </button>
              )}
            </div>
          </section>

          {!billing.has_access && (
            <p className="rounded-lg bg-[#fde3e6] px-4 py-3 text-sm text-[#f3263a]">
              Subscribe to invite clients and assign new workouts. Your existing clients and their history are safe and they can keep training.
            </p>
          )}

          {billing.plan !== 'founding' && (
            <div className="grid gap-4 sm:grid-cols-2">
              {PAID_PLANS.map((p) => {
                const current = paidActive && billing.plan === p.id
                return (
                  <section key={p.id} className={`card flex flex-col p-5 ${current ? 'ring-2 ring-[#28a9e8]' : ''}`}>
                    <p className="font-display text-lg font-semibold text-[#0f2a3a]">{p.name}</p>
                    <p className="text-xs text-[#64748b]">{p.who}</p>
                    <p className="mt-3"><span className="font-display text-3xl font-bold text-[#0f2a3a]">{p.price}</span><span className="text-sm text-[#64748b]">/month</span></p>
                    <ul className="mt-3 flex-1 space-y-1.5 text-sm text-[#475569]">
                      {[p.clients, 'Goal programmes, milestones and progress', 'Client insights and check-ins', 'Free app for your clients'].map((f) => (
                        <li key={f} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-[#28a9e8]" />{f}</li>
                      ))}
                    </ul>
                    {current ? (
                      <p className="mt-4 rounded-xl bg-[#eef7fc] py-2.5 text-center text-sm font-semibold text-[#1787c4]">Current plan</p>
                    ) : (
                      <button onClick={() => run(p.id, () => startCheckout(p.id))} disabled={!!busy} className="btn-primary mt-4 justify-center">
                        {busy === p.id ? <Spinner size={16} /> : null}
                        {paidActive ? `Switch to ${p.name}` : `Subscribe to ${p.name}`}
                      </button>
                    )}
                  </section>
                )
              })}
            </div>
          )}

          <p className="flex items-start gap-2 text-xs text-[#64748b]">
            <ShieldCheck size={16} className="shrink-0 text-[#28a9e8]" />
            Payments are processed securely by Paystack. KineTic never sees your card details. Cancel any time from Manage subscription.
          </p>
        </>
      )}
    </div>
  )
}
