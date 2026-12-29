// Trainer billing with Paystack.
// Body: { action: 'checkout', plan: 'solo' | 'pro' } -> { url }   (Paystack checkout page)
//       { action: 'verify', reference: string }       -> { status } (after returning from checkout)
//       { action: 'manage' }                          -> { url }   (Paystack page to change card or cancel)
import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

const PLANS = {
  solo: { amount: 19900, code: () => Deno.env.get('PAYSTACK_PLAN_SOLO') },
  pro: { amount: 29900, code: () => Deno.env.get('PAYSTACK_PLAN_PRO') },
} as const
type PaidPlan = keyof typeof PLANS

async function paystack(path: string, init: RequestInit = {}) {
  const res = await fetch(`${Deno.env.get('PAYSTACK_API_URL') || 'https://api.paystack.co'}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${Deno.env.get('PAYSTACK_SECRET_KEY')}`,
      'Content-Type': 'application/json',
    },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || body.status === false) throw new Error(body.message || `Paystack error ${res.status}`)
  return body.data
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  if (!Deno.env.get('PAYSTACK_SECRET_KEY')) return json({ error: 'Payments are not set up yet' }, 503)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Not signed in' }, 401)
  const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: { user } } = await userClient.auth.getUser()
  if (!user?.email) return json({ error: 'Not signed in' }, 401)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: profile } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (profile?.role !== 'trainer') return json({ error: 'Only trainers have a subscription' }, 403)
  const { data: sub } = await admin.from('trainer_subscriptions').select('*').eq('trainer_id', user.id).maybeSingle()

  let body: { action?: string; plan?: string; reference?: string }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid request body' }, 400)
  }

  try {
    if (body.action === 'checkout') {
      const plan = body.plan as PaidPlan
      const planCode = PLANS[plan]?.code()
      if (!planCode) return json({ error: 'Unknown plan' }, 400)
      if (sub?.plan === plan && sub.paystack_subscription_code && ['active', 'non_renewing'].includes(sub.status)) {
        return json({ error: `You're already on ${plan === 'solo' ? 'Solo' : 'Pro'}` }, 400)
      }
      const appUrl = (Deno.env.get('APP_URL') || req.headers.get('origin') || '').replace(/\/$/, '')
      const data = await paystack('/transaction/initialize', {
        method: 'POST',
        body: JSON.stringify({
          email: user.email,
          amount: PLANS[plan].amount,
          currency: 'ZAR',
          plan: planCode,
          channels: ['card'],
          callback_url: `${appUrl}/trainer/billing`,
          metadata: { trainer_id: user.id, plan },
        }),
      })
      return json({ url: data.authorization_url })
    }

    if (body.action === 'verify') {
      if (!body.reference) return json({ error: 'reference is required' }, 400)
      const tx = await paystack(`/transaction/verify/${encodeURIComponent(body.reference)}`)
      const plan = (Object.keys(PLANS) as PaidPlan[]).find((p) => PLANS[p].code() === (tx.plan_object?.plan_code ?? tx.plan))
      if (tx.metadata?.trainer_id !== user.id || !plan) return json({ status: 'not_found' })
      if (tx.status !== 'success') return json({ status: tx.status })
      // An old reference must not restore a plan the trainer has since replaced with a newer subscription.
      if (sub && sub.plan !== plan && ['solo', 'pro'].includes(sub.plan)) {
        const paidAt = new Date(tx.paid_at || 0)
        const current = sub.paystack_subscription_code
          ? await paystack(`/subscription/${encodeURIComponent(sub.paystack_subscription_code)}`).catch(() => null)
          : null
        // If Paystack can't confirm the current subscription, leave the plan for the webhook to settle.
        if (sub.paystack_subscription_code && !current?.createdAt) return json({ status: 'pending' })
        const replacedAt = current?.createdAt ? new Date(current.createdAt) : new Date(sub.updated_at)
        if (replacedAt && replacedAt > paidAt) return json({ status: 'superseded' })
      }
      const periodEnd = new Date(new Date(tx.paid_at || Date.now()).getTime() + 31 * 86400000).toISOString()
      await admin.from('trainer_subscriptions').upsert({
        trainer_id: user.id,
        plan,
        status: 'active',
        paystack_customer_code: tx.customer?.customer_code ?? sub?.paystack_customer_code ?? null,
        // The webhook replaces this with Paystack's next payment date.
        current_period_end: sub?.plan === plan && sub.current_period_end && sub.current_period_end > periodEnd ? sub.current_period_end : periodEnd,
        updated_at: new Date().toISOString(),
      })
      return json({ status: 'success', plan })
    }

    if (body.action === 'manage') {
      if (!sub?.paystack_subscription_code) return json({ error: 'No active subscription' }, 400)
      const data = await paystack(`/subscription/${encodeURIComponent(sub.paystack_subscription_code)}/manage/link`)
      return json({ url: data.link })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Payment error' }, 502)
  }
})
