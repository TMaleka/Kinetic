-- Trainer subscriptions (Paystack). Clients are always free.
-- Plans: trial (14 days, 15 active clients), solo (R199, 15 active clients), pro (R299, unlimited), founding (free, unlimited).
-- Rows are written only by the Paystack edge functions (service role) and the triggers below.

CREATE TABLE IF NOT EXISTS public.trainer_subscriptions (
  trainer_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan text NOT NULL DEFAULT 'trial' CHECK (plan IN ('trial', 'solo', 'pro', 'founding')),
  status text NOT NULL DEFAULT 'trialing'
    CHECK (status IN ('trialing', 'active', 'non_renewing', 'past_due', 'cancelled')),
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  paystack_customer_code text,
  paystack_subscription_code text,
  paystack_email_token text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.trainer_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public.trainer_subscriptions FROM anon, authenticated;

DROP POLICY IF EXISTS "subscriptions_select_own" ON public.trainer_subscriptions;
CREATE POLICY "subscriptions_select_own" ON public.trainer_subscriptions
  FOR SELECT TO authenticated
  USING (trainer_id = auth.uid());

CREATE OR REPLACE FUNCTION public.plan_client_limit(p_plan text)
RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_plan IN ('trial', 'solo') THEN 15 ELSE NULL END;
$$;

-- Whether the trainer may invite clients and assign new workouts.
-- Trainers without a row (none after the backfill below) keep access, so nobody is locked out by accident.
CREATE OR REPLACE FUNCTION public.trainer_has_access(p_trainer_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((
    SELECT s.plan = 'founding'
      OR (s.status = 'trialing' AND s.trial_ends_at > now())
      OR (s.status IN ('active', 'non_renewing') AND (s.current_period_end IS NULL OR s.current_period_end > now()))
      -- Paystack retries failed renewals; keep access for 7 days while it does.
      OR (s.status = 'past_due' AND coalesce(s.current_period_end, now()) + interval '7 days' > now())
    FROM trainer_subscriptions s WHERE s.trainer_id = p_trainer_id
  ), true);
$$;
-- Internal only (used by the SECURITY DEFINER functions below); trainers read their own status via get_billing_status().
REVOKE ALL ON FUNCTION public.trainer_has_access(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_billing_status()
RETURNS json LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT json_build_object(
    'plan', s.plan,
    'status', s.status,
    'trial_ends_at', s.trial_ends_at,
    'current_period_end', s.current_period_end,
    'has_subscription', s.paystack_subscription_code IS NOT NULL,
    'has_access', public.trainer_has_access(auth.uid()),
    'client_limit', public.plan_client_limit(s.plan),
    'active_clients', (SELECT count(*) FROM trainer_client_links l WHERE l.trainer_id = auth.uid() AND l.status = 'active')
  )
  FROM trainer_subscriptions s WHERE s.trainer_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.get_billing_status() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_billing_status() TO authenticated;

-- Every new trainer starts a 14-day trial.
CREATE OR REPLACE FUNCTION public.start_trainer_trial()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.role = 'trainer' THEN
    INSERT INTO trainer_subscriptions (trainer_id, plan, status, trial_ends_at)
    VALUES (NEW.id, 'trial', 'trialing', now() + interval '14 days')
    ON CONFLICT (trainer_id) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.start_trainer_trial() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS start_trainer_trial ON public.profiles;
CREATE TRIGGER start_trainer_trial AFTER INSERT OR UPDATE OF role ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.start_trainer_trial();

-- Trainers who signed up before subscriptions existed are founding trainers (free).
INSERT INTO public.trainer_subscriptions (trainer_id, plan, status)
SELECT id, 'founding', 'active' FROM public.profiles WHERE role = 'trainer'
ON CONFLICT (trainer_id) DO NOTHING;

-- Server-side limits. They apply to signed-in users only, so the service role and migrations are unaffected.
CREATE OR REPLACE FUNCTION public.enforce_trainer_access()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.trainer_id = auth.uid() AND NOT public.trainer_has_access(NEW.trainer_id) THEN
    RAISE EXCEPTION 'Your KineTic trial or subscription has ended. Subscribe on the Billing page to continue.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enforce_trainer_access() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_trainer_access ON public.workout_plans;
CREATE TRIGGER enforce_trainer_access BEFORE INSERT ON public.workout_plans
  FOR EACH ROW EXECUTE FUNCTION public.enforce_trainer_access();
DROP TRIGGER IF EXISTS enforce_trainer_access ON public.workout_sessions;
CREATE TRIGGER enforce_trainer_access BEFORE INSERT ON public.workout_sessions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_trainer_access();

CREATE OR REPLACE FUNCTION public.check_client_capacity(p_trainer_id uuid, p_new_client uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_plan text;
  v_limit integer;
BEGIN
  IF NOT public.trainer_has_access(p_trainer_id) THEN
    IF p_trainer_id = auth.uid() THEN
      RAISE EXCEPTION 'Your KineTic trial or subscription has ended. Subscribe on the Billing page to add clients.';
    END IF;
    RAISE EXCEPTION 'Your trainer can''t add new clients right now. Ask them to check their KineTic plan.';
  END IF;
  SELECT plan INTO v_plan FROM trainer_subscriptions WHERE trainer_id = p_trainer_id;
  v_limit := public.plan_client_limit(v_plan);
  IF v_limit IS NOT NULL AND (
    SELECT count(*) FROM trainer_client_links
    WHERE trainer_id = p_trainer_id AND status = 'active'
      AND client_id IS DISTINCT FROM p_new_client
  ) >= v_limit THEN
    IF p_trainer_id = auth.uid() THEN
      RAISE EXCEPTION 'Your plan includes up to % active clients. Upgrade to Pro on the Billing page for unlimited clients.', v_limit;
    END IF;
    RAISE EXCEPTION 'Your trainer''s plan is full right now. Ask them to upgrade so you can join.';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.check_client_capacity(uuid, uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_invitation_capacity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    PERFORM public.check_client_capacity(NEW.trainer_id, NULL);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enforce_invitation_capacity() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_invitation_capacity ON public.invitations;
CREATE TRIGGER enforce_invitation_capacity BEFORE INSERT ON public.invitations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_invitation_capacity();

CREATE OR REPLACE FUNCTION public.enforce_link_capacity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.status = 'active'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active') THEN
    PERFORM public.check_client_capacity(NEW.trainer_id, NEW.client_id);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enforce_link_capacity() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_link_capacity ON public.trainer_client_links;
CREATE TRIGGER enforce_link_capacity BEFORE INSERT OR UPDATE OF status ON public.trainer_client_links
  FOR EACH ROW EXECUTE FUNCTION public.enforce_link_capacity();
