-- Security hardening before launch.

-- 1. Profiles are visible only to yourself, your linked trainer/clients, and the trainer
--    who has a pending invitation for your email. Previously every signed-in user could
--    read every profile (names, emails, phone numbers).
-- The signed-in account's current email. The JWT copy can lag an email change by up to an hour.
CREATE OR REPLACE FUNCTION public.current_auth_email()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT lower(email) FROM auth.users WHERE id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.current_auth_email() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.current_auth_email() TO authenticated;

CREATE OR REPLACE FUNCTION public.can_view_profile(p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM trainer_client_links l
      WHERE (l.trainer_id = auth.uid() AND l.client_id = p_id)
         OR (l.client_id = auth.uid() AND l.trainer_id = p_id)
    )
    OR EXISTS (
      SELECT 1 FROM invitations i
      WHERE i.trainer_id = p_id
        AND i.status = 'pending'
        AND i.expires_at > now()
        AND lower(i.email) = public.current_auth_email()
    );
$$;
REVOKE ALL ON FUNCTION public.can_view_profile(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_view_profile(uuid) TO authenticated;

DROP POLICY IF EXISTS "profiles_select_all" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_related" ON public.profiles;
CREATE POLICY "profiles_select_related" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.can_view_profile(id));

-- Profiles are created only by the signup trigger.
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;

-- 2. Users cannot change their own account type or email through the API.
--    Role is set once at signup; email follows the verified auth email.
CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Profile id cannot be changed';
    END IF;
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Account type cannot be changed';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Email can only be changed in your account settings';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS protect_profile_fields ON public.profiles;
CREATE TRIGGER protect_profile_fields BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_fields();

-- The account type chosen at signup is stored by the trigger, so no client-side
-- role update is needed.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, role, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    CASE WHEN NEW.raw_user_meta_data ->> 'role' = 'trainer' THEN 'trainer' ELSE 'client' END,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM public, anon, authenticated;

-- Trainers who signed up while the role was set client-side but whose update didn't land.
UPDATE public.profiles p SET role = 'trainer'
FROM auth.users u
WHERE u.id = p.id
  AND p.role = 'client'
  AND u.raw_user_meta_data ->> 'role' = 'trainer'
  AND NOT EXISTS (SELECT 1 FROM public.trainer_client_links l WHERE l.client_id = p.id);

CREATE OR REPLACE FUNCTION public.sync_profile_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.profiles SET email = NEW.email WHERE id = NEW.id AND email IS DISTINCT FROM NEW.email;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_profile_email() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_email_changed ON auth.users;
CREATE TRIGGER on_auth_user_email_changed
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_email();

-- 3. Invitations: only a trainer can invite, and only in their own name.
CREATE OR REPLACE FUNCTION public.create_invitation(p_trainer_id uuid, p_email text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_email text := lower(trim(coalesce(p_email, '')));
  v_invite_code text;
  v_invitation_id uuid;
BEGIN
  IF p_trainer_id IS DISTINCT FROM auth.uid()
     OR NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'trainer') THEN
    RAISE EXCEPTION 'Only trainers can invite clients';
  END IF;
  IF v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address';
  END IF;

  IF EXISTS (
    SELECT 1 FROM invitations
    WHERE trainer_id = p_trainer_id AND lower(email) = v_email
      AND status = 'pending' AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'Pending invitation already exists for this email';
  END IF;

  v_invite_code := generate_invite_code();
  WHILE EXISTS (SELECT 1 FROM invitations WHERE invite_code = v_invite_code) LOOP
    v_invite_code := generate_invite_code();
  END LOOP;

  INSERT INTO invitations (trainer_id, email, invite_code)
  VALUES (p_trainer_id, v_email, v_invite_code)
  RETURNING id INTO v_invitation_id;

  RETURN v_invitation_id;
END $$;
REVOKE ALL ON FUNCTION public.create_invitation(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_invitation(uuid, text) TO authenticated;

DROP POLICY IF EXISTS "invitations_insert_trainer" ON public.invitations;
CREATE POLICY "invitations_insert_trainer" ON public.invitations
  FOR INSERT TO authenticated
  WITH CHECK (
    trainer_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'trainer')
  );

-- Match invitations against the signed-in account's email, not the editable profile copy.
DROP POLICY IF EXISTS "invitations_select_client" ON public.invitations;
CREATE POLICY "invitations_select_client" ON public.invitations
  FOR SELECT TO authenticated
  USING (lower(email) = public.current_auth_email());

-- Accepting goes through accept_invitation(), which also creates the trainer link.
DROP POLICY IF EXISTS "invitations_accept_client" ON public.invitations;

-- Correct any profile email that was edited away from the account's auth email.
UPDATE public.profiles p SET email = u.email
FROM auth.users u
WHERE u.id = p.id AND p.email IS DISTINCT FROM u.email;

-- Check the invitation against the signed-in account's email, not the profile copy.
CREATE OR REPLACE FUNCTION public.accept_invitation(p_invitation_id uuid, p_client_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_invitation record;
BEGIN
  IF p_client_id IS DISTINCT FROM auth.uid() THEN
    RETURN false;
  END IF;

  SELECT * INTO v_invitation
  FROM invitations
  WHERE id = p_invitation_id AND status = 'pending' AND expires_at > now()
  FOR UPDATE;

  IF NOT FOUND OR lower(v_invitation.email) IS DISTINCT FROM public.current_auth_email() THEN
    RETURN false;
  END IF;

  UPDATE invitations
  SET status = 'accepted', accepted_at = now(), accepted_by = p_client_id
  WHERE id = p_invitation_id;

  PERFORM set_config('kinetic.linking', 'on', true);
  INSERT INTO trainer_client_links (trainer_id, client_id, status)
  VALUES (v_invitation.trainer_id, p_client_id, 'active')
  ON CONFLICT (trainer_id, client_id) DO UPDATE
  SET status = 'active', started_at = CURRENT_DATE;
  PERFORM set_config('kinetic.linking', 'off', true);

  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.accept_invitation(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.accept_invitation(uuid, uuid) TO authenticated;

-- 4. Workout sessions and activity events must belong to a real trainer-client pair.
--    Previously a user could create a session naming any trainer or any client.
DROP POLICY IF EXISTS "sessions_insert" ON public.workout_sessions;
CREATE POLICY "sessions_insert" ON public.workout_sessions
  FOR INSERT TO authenticated
  WITH CHECK (
    (trainer_id = auth.uid() OR client_id = auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.trainer_client_links tcl
      WHERE tcl.trainer_id = workout_sessions.trainer_id
        AND tcl.client_id = workout_sessions.client_id
        AND tcl.status = 'active'
    )
  );

DROP POLICY IF EXISTS "sessions_update" ON public.workout_sessions;
CREATE POLICY "sessions_update" ON public.workout_sessions
  FOR UPDATE TO authenticated
  USING (client_id = auth.uid() OR trainer_id = auth.uid())
  WITH CHECK (
    (client_id = auth.uid() OR trainer_id = auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.trainer_client_links tcl
      WHERE tcl.trainer_id = workout_sessions.trainer_id
        AND tcl.client_id = workout_sessions.client_id
    )
  );

DROP POLICY IF EXISTS "activity_insert" ON public.activity_timeline;
CREATE POLICY "activity_insert" ON public.activity_timeline
  FOR INSERT TO authenticated
  WITH CHECK (
    (client_id = auth.uid() OR trainer_id = auth.uid())
    AND (
      trainer_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.trainer_client_links tcl
        WHERE tcl.trainer_id = activity_timeline.trainer_id
          AND tcl.client_id = activity_timeline.client_id
      )
    )
  );
