-- Weekly summaries are only ever written by the recipient, so a linked trainer or
-- client cannot pre-empt (and suppress) someone else's weekly recap.
DROP POLICY IF EXISTS "notifications_insert_linked" ON public.notifications;
CREATE POLICY "notifications_insert_linked" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    notifications.type <> 'weekly_summary'
    AND EXISTS (
      SELECT 1 FROM public.trainer_client_links tcl
      WHERE tcl.status = 'active'
      AND (
        (tcl.trainer_id = auth.uid() AND tcl.client_id = notifications.user_id)
        OR (tcl.client_id = auth.uid() AND tcl.trainer_id = notifications.user_id)
      )
    )
  );
