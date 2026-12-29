// Receives Paystack events and keeps trainer_subscriptions in sync.
// Deploy with --no-verify-jwt: Paystack does not send a Supabase token; the Paystack signature is checked instead.
import { createClient } from 'npm:@supabase/supabase-js@2'

const encoder = new TextEncoder()

async function hmacHex(key: string, message: Uint8Array) {
  const cryptoKey = await crypto.subtle.importKey('raw', encoder.encode(key), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, message))
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function concat(a: Uint8Array, b: Uint8Array) {
  const out = new Uint8Array(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}

// Paystack-Signature: t=<unix>,v1=<key id>:<hex>  (signing secret, whsec_...)
// Falls back to the legacy x-paystack-signature: HMAC SHA512 of the body with the secret key.
async function verify(req: Request, raw: Uint8Array) {
  const signingSecret = Deno.env.get('PAYSTACK_WEBHOOK_SECRET')
  const header = req.headers.get('paystack-signature')
  if (signingSecret && header) {
    let t: string | null = null
    const sigs: string[] = []
    for (const part of header.split(',')) {
      const i = part.indexOf('=')
      if (i === -1) continue
      const key = part.slice(0, i).trim()
      const value = part.slice(i + 1).trim()
      if (key === 't') t = value
      else if (key === 'v1' && value.includes(':')) sigs.push(value.slice(value.indexOf(':') + 1))
    }
    if (!t || !/^\d+$/.test(t) || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false
    const expected = await hmacHex(signingSecret, concat(encoder.encode(`${t}.`), raw))
    return sigs.some((s) => safeEqual(s, expected))
  }
  const legacy = req.headers.get('x-paystack-signature')
  const secretKey = Deno.env.get('PAYSTACK_SECRET_KEY')
  if (!legacy || !secretKey) return false
  return safeEqual(legacy, await hmacHex(secretKey, raw))
}

const API = () => Deno.env.get('PAYSTACK_API_URL') || 'https://api.paystack.co'

async function paystack(path: string, init: RequestInit = {}) {
  const res = await fetch(`${API()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${Deno.env.get('PAYSTACK_SECRET_KEY')}`, 'Content-Type': 'application/json' },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || body.status === false) throw new Error(body.message || `Paystack error ${res.status}`)
  return body.data
}

async function disable(code?: string, token?: string | null) {
  if (!code || !token) return false
  return paystack('/subscription/disable', { method: 'POST', body: JSON.stringify({ code, token }) }).then(() => true, () => false)
}

function planFor(code?: string | null) {
  if (!code) return null
  if (code === Deno.env.get('PAYSTACK_PLAN_SOLO')) return 'solo'
  if (code === Deno.env.get('PAYSTACK_PLAN_PRO')) return 'pro'
  return null
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const raw = new Uint8Array(await req.arrayBuffer())
  if (!(await verify(req, raw))) return new Response('Invalid signature', { status: 401 })

  let event: { event?: string; data?: Record<string, any> }
  try {
    event = JSON.parse(new TextDecoder().decode(raw))
  } catch {
    return new Response('Invalid body', { status: 400 })
  }
  const data = event.data ?? {}
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  // Find the trainer: checkout metadata, then the stored Paystack customer, then the account email.
  const customerCode: string | undefined = data.customer?.customer_code
  const subscriptionCode: string | undefined = data.subscription_code ?? data.subscription?.subscription_code
  let trainerId: string | undefined = data.metadata?.trainer_id
  if (!trainerId && subscriptionCode) {
    const { data: rows } = await admin.from('trainer_subscriptions').select('trainer_id').eq('paystack_subscription_code', subscriptionCode).limit(1)
    trainerId = rows?.[0]?.trainer_id
  }
  if (!trainerId && customerCode) {
    const { data: rows } = await admin.from('trainer_subscriptions').select('trainer_id').eq('paystack_customer_code', customerCode)
      .order('updated_at', { ascending: false }).limit(1)
    trainerId = rows?.[0]?.trainer_id
  }
  if (!trainerId && data.customer?.email) {
    const { data: row } = await admin.from('profiles').select('id').eq('role', 'trainer').ilike('email', data.customer.email).limit(1)
    trainerId = row?.[0]?.id
  }
  if (!trainerId) return new Response('ok')

  const { data: sub } = await admin.from('trainer_subscriptions').select('*').eq('trainer_id', trainerId).maybeSingle()
  const now = new Date().toISOString()
  const update: Record<string, unknown> = { trainer_id: trainerId, updated_at: now }
  if (customerCode) update.paystack_customer_code = customerCode
  const isCurrent = !sub?.paystack_subscription_code || sub.paystack_subscription_code === subscriptionCode

  switch (event.event) {
    case 'subscription.create': {
      const plan = planFor(data.plan?.plan_code)
      if (!plan) return new Response('ok')
      // Switching plans: keep the newest subscription and cancel the other, so the trainer isn't billed twice.
      if (sub?.paystack_subscription_code && sub.paystack_subscription_code !== subscriptionCode) {
        const stored = await paystack(`/subscription/${encodeURIComponent(sub.paystack_subscription_code)}`).catch(() => null)
        const storedIsNewer = stored?.createdAt && data.createdAt && new Date(stored.createdAt) > new Date(data.createdAt)
        if (storedIsNewer) {
          // A late event for an older subscription: cancel that one and leave billing as it is.
          if (!(await disable(subscriptionCode, data.email_token))) return new Response('Could not cancel older subscription', { status: 500 })
          return new Response('ok')
        }
        const storedActive = !stored || ['active', 'non-renewing', 'attention'].includes(stored.status)
        // Paystack retries the event if this fails, so the switch is only saved once the old plan is cancelled.
        if (storedActive && !(await disable(sub.paystack_subscription_code, sub.paystack_email_token ?? stored?.email_token))) {
          return new Response('Could not cancel previous subscription', { status: 500 })
        }
      }
      Object.assign(update, {
        plan,
        status: 'active',
        paystack_subscription_code: subscriptionCode,
        paystack_email_token: data.email_token ?? null,
        current_period_end: data.next_payment_date ?? null,
      })
      break
    }
    case 'charge.success': {
      const plan = planFor(data.plan?.plan_code ?? data.plan)
      if (!plan) return new Response('ok')
      Object.assign(update, { plan, status: 'active' })
      if (!sub?.current_period_end || sub.plan !== plan || new Date(sub.current_period_end) < new Date()) {
        update.current_period_end = new Date(Date.now() + 31 * 86400000).toISOString()
      }
      break
    }
    case 'invoice.update':
    case 'invoice.create': {
      if (!isCurrent) return new Response('ok')
      if (data.paid || data.status === 'success') update.status = 'active'
      if (data.subscription?.next_payment_date) update.current_period_end = data.subscription.next_payment_date
      break
    }
    case 'invoice.payment_failed':
      if (!isCurrent) return new Response('ok')
      update.status = 'past_due'
      break
    case 'subscription.not_renew':
      if (!isCurrent) return new Response('ok')
      update.status = 'non_renewing'
      break
    case 'subscription.disable':
      if (!isCurrent) return new Response('ok')
      update.status = 'cancelled'
      break
    default:
      return new Response('ok')
  }

  const { error } = await admin.from('trainer_subscriptions').upsert(update)
  if (error) return new Response(error.message, { status: 500 })
  return new Response('ok')
})
