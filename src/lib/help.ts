export const HELP: Record<'trainer' | 'client', { title: string; body: string }[]> = {
  trainer: [
    { title: 'Invite clients', body: 'Go to Clients → Invite client. Share the invite code with your client; they accept it from their Profile page after signing up with the same email.' },
    { title: 'Build a plan', body: 'Menu → New plan (or Workout plans → Create plan). Add days and exercises, then either assign it to a client straight away or save it as a template.' },
    { title: 'Assign workouts', body: 'Open a client and click "Assign workout". Keep "Schedule sessions automatically" ticked so the workouts appear on the client\'s calendar.' },
    { title: 'Review goals', body: 'New clients\' onboarding goals show on Home. Open Insights from the menu to confirm or adjust them.' },
    { title: 'Check-ins and nudges', body: 'Clients send a weekly check-in from their menu. Read and reply on the client\'s page. Use the WhatsApp buttons to nudge clients who missed a session or haven\'t checked in.' },
  ],
  client: [
    { title: 'Connect with a trainer', body: 'Ask your trainer to invite you using the email you signed up with. Pending invitations show on your Profile page.' },
    { title: 'Do a workout', body: 'On Home, tap Start now, or open Workouts from the menu and tap a scheduled session. Log your reps and weight, tick each set, then complete the workout.' },
    { title: 'Track progress', body: 'Use Progress in the menu (or Log progress on Home) to log your readings and add progress photos. Your trainer can see these too.' },
    { title: 'Weekly check-in and reminders', body: 'Send your weekly check-in from Check-in in the menu. On Workouts, tap "Remind me: add to calendar" to get alerts on your phone before each workout.' },
  ],
};
