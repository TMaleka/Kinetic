import { supabase } from './supabase'

export type BillingPlan = 'trial' | 'solo' | 'pro' | 'founding'
export type BillingStatus = {
  plan: BillingPlan
  status: 'trialing' | 'active' | 'non_renewing' | 'past_due' | 'cancelled'
  trial_ends_at: string | null
  current_period_end: string | null
  has_subscription: boolean
  has_access: boolean
  client_limit: number | null
  active_clients: number
}

export const PAID_PLANS = [
  { id: 'solo' as const, name: 'Solo', price: 'R199', clients: 'Up to 15 active clients', who: 'For independent trainers starting out' },
  { id: 'pro' as const, name: 'Pro', price: 'R299', clients: 'Unlimited active clients', who: 'For trainers with a larger client base' },
]

export const PLAN_NAME: Record<BillingPlan, string> = { trial: 'Free trial', solo: 'Solo', pro: 'Pro', founding: 'Founding trainer' }

// Returns null when billing isn't set up on the database yet (migration 018 not applied).
export async function getBillingStatus(): Promise<BillingStatus | null> {
  const { data, error } = await supabase.rpc('get_billing_status')
  if (error || !data) return null
  return data as BillingStatus
}

async function callPaystack(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('paystack', { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const detail = ctx ? await ctx.json().catch(() => null) : null
    throw new Error(detail?.error || 'Payments are not available right now. Please try again later.')
  }
  return data as { url?: string; status?: string; plan?: string; error?: string }
}

export async function startCheckout(plan: 'solo' | 'pro') {
  const { url } = await callPaystack({ action: 'checkout', plan })
  if (url) window.location.assign(url)
}

export async function openManageSubscription() {
  const { url } = await callPaystack({ action: 'manage' })
  if (url) window.location.assign(url)
}

export async function verifyPayment(reference: string) {
  return callPaystack({ action: 'verify', reference })
}

export function daysLeft(iso: string | null) {
  if (!iso) return 0
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000))
}
