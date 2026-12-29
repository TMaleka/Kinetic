import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { daysLeft, getBillingStatus, type BillingStatus } from '../lib/billing'

// Shown on trainer Home when the trial is ending, a payment failed, or access has ended.
export function BillingNotice() {
  const [b, setB] = useState<BillingStatus | null>(null)
  useEffect(() => { getBillingStatus().then(setB) }, [])
  if (!b || b.plan === 'founding') return null

  let text: string | null = null
  if (!b.has_access) text = 'Your KineTic access has ended. Subscribe to invite clients and assign new workouts.'
  else if (b.status === 'past_due') text = 'Your last payment failed. Update your card to keep access.'
  else if (b.plan === 'trial' && daysLeft(b.trial_ends_at) <= 3) {
    const d = daysLeft(b.trial_ends_at)
    text = `Your free trial ends in ${d} day${d === 1 ? '' : 's'}. Choose a plan to keep coaching without interruption.`
  }
  if (!text) return null

  return (
    <Link to="/trainer/billing" className="block rounded-xl border border-[#f9c5cb] bg-[#fff5f6] px-4 py-3 text-sm text-[#b4142a] transition hover:bg-[#fde3e6]">
      {text} <span className="font-semibold underline">Go to Billing</span>
    </Link>
  )
}
