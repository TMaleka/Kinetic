-- Trainer feedback on completed workouts.
ALTER TABLE public.workout_sessions ADD COLUMN IF NOT EXISTS trainer_feedback text CHECK (char_length(trainer_feedback) <= 2000);
ALTER TABLE public.workout_sessions ADD COLUMN IF NOT EXISTS feedback_at timestamptz;

-- Feedback columns are only written via give_workout_feedback().
CREATE OR REPLACE FUNCTION public.protect_workout_feedback()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('kinetic.feedback', true) IS DISTINCT FROM 'on' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.trainer_feedback := NULL;
      NEW.feedback_at := NULL;
    ELSE
      NEW.trainer_feedback := OLD.trainer_feedback;
      NEW.feedback_at := OLD.feedback_at;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS workout_sessions_protect_feedback ON public.workout_sessions;
CREATE TRIGGER workout_sessions_protect_feedback
  BEFORE INSERT OR UPDATE ON public.workout_sessions
  FOR EACH ROW EXECUTE FUNCTION public.protect_workout_feedback();

CREATE OR REPLACE FUNCTION public.give_workout_feedback(p_session_id uuid, p_feedback text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM workout_sessions ws
    JOIN trainer_client_links tcl ON tcl.client_id = ws.client_id AND tcl.trainer_id = auth.uid() AND tcl.status = 'active'
    WHERE ws.id = p_session_id AND ws.trainer_id = auth.uid() AND ws.status = 'completed'
  ) THEN
    RAISE EXCEPTION 'Completed workout not found';
  END IF;
  PERFORM set_config('kinetic.feedback', 'on', true);
  UPDATE workout_sessions
    SET trainer_feedback = NULLIF(trim(p_feedback), ''),
        feedback_at = CASE WHEN NULLIF(trim(p_feedback), '') IS NULL THEN NULL ELSE now() END
    WHERE id = p_session_id;
  PERFORM set_config('kinetic.feedback', 'off', true);
END $$;

REVOKE ALL ON FUNCTION public.give_workout_feedback(uuid, text) FROM public;
GRANT EXECUTE ON FUNCTION public.give_workout_feedback(uuid, text) TO authenticated;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'workout_reminder', 'workout_completed', 'workout_missed', 'measurement_logged',
  'photo_uploaded', 'client_linked', 'plan_assigned', 'goal_updated',
  'checkin_due', 'checkin_submitted', 'checkin_reply', 'workout_feedback'
));
