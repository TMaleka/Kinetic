-- Goal-based programmes: a time-bound plan linked to the client's goal, with phases,
-- weekly repeating training days, milestones and a trainer-overridable status.

ALTER TABLE public.workout_plans
  ADD COLUMN IF NOT EXISTS goal_id uuid REFERENCES public.client_goals(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS weeks int CHECK (weeks BETWEEN 1 AND 52),
  ADD COLUMN IF NOT EXISTS start_date date,
  ADD COLUMN IF NOT EXISTS phases jsonb,
  ADD COLUMN IF NOT EXISTS starting_point text,
  ADD COLUMN IF NOT EXISTS status_override text CHECK (status_override IN ('on_track', 'at_risk', 'behind', 'ahead')),
  ADD COLUMN IF NOT EXISTS status_override_reason text,
  ADD COLUMN IF NOT EXISTS status_override_at timestamptz;

-- 0 = first day of each programme week; null = consecutive days (non-programme plans).
ALTER TABLE public.plan_days ADD COLUMN IF NOT EXISTS week_day int CHECK (week_day BETWEEN 0 AND 6);

-- Cardio targets and actuals (distance in km, time in minutes).
ALTER TABLE public.plan_exercises
  ADD COLUMN IF NOT EXISTS target_distance_km numeric,
  ADD COLUMN IF NOT EXISTS target_duration_min numeric;
ALTER TABLE public.session_logs
  ADD COLUMN IF NOT EXISTS distance_km numeric,
  ADD COLUMN IF NOT EXISTS duration_min numeric;

CREATE TABLE IF NOT EXISTS public.programme_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.workout_plans(id) ON DELETE CASCADE,
  week int NOT NULL CHECK (week BETWEEN 1 AND 52),
  title text NOT NULL,
  -- distance / weight / duration: best logged on `exercise` (any exercise if blank);
  -- goal_metric: latest reading of the goal metric `metric_key`; workouts: completed programme workouts;
  -- manual: the trainer records `actual`.
  measure text NOT NULL CHECK (measure IN ('distance', 'weight', 'duration', 'goal_metric', 'workouts', 'manual')),
  exercise text,
  metric_key text,
  target numeric,
  unit text,
  lower_is_better boolean NOT NULL DEFAULT false,
  actual numeric,
  actual_at timestamptz,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE public.programme_milestones ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_programme_milestones_plan ON public.programme_milestones(plan_id);

DROP POLICY IF EXISTS "milestones_select" ON public.programme_milestones;
CREATE POLICY "milestones_select" ON public.programme_milestones
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workout_plans p
    WHERE p.id = programme_milestones.plan_id AND (p.trainer_id = auth.uid() OR p.client_id = auth.uid())
  ));

DROP POLICY IF EXISTS "milestones_write" ON public.programme_milestones;
CREATE POLICY "milestones_write" ON public.programme_milestones
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workout_plans p WHERE p.id = programme_milestones.plan_id AND p.trainer_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workout_plans p WHERE p.id = programme_milestones.plan_id AND p.trainer_id = auth.uid()));
