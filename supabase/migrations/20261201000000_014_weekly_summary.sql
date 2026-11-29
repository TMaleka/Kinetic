-- In-app weekly progress summaries for clients and trainers.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'workout_reminder', 'workout_completed', 'workout_missed', 'measurement_logged',
  'photo_uploaded', 'client_linked', 'plan_assigned', 'goal_updated',
  'checkin_due', 'checkin_submitted', 'checkin_reply', 'workout_feedback', 'weekly_summary'
));
