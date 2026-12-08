// StudyFit push dispatcher (Supabase Edge Function, Deno).
// Sends unsent in-app notifications as Web Push to people who switched on phone alerts:
// at most 3 pushes per person per day, never in their quiet hours (the scheduler already
// respects quiet hours when it creates notifications).
//
// Setup (once, by a human — never paste keys into chat):
//   1. npx web-push generate-vapid-keys
//   2. Supabase → Edge Functions → Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
//      (mailto:you@podarinternationalschool.com), PUSH_DISPATCH_SECRET (any long random string)
//   3. Vercel env: NEXT_PUBLIC_VAPID_PUBLIC_KEY = the same public key; redeploy.
//   4. supabase functions deploy push-dispatch --no-verify-jwt
//   5. Run supabase/migrations/pending/push_dispatch_cron.sql in the SQL editor
//      (replace the placeholder first).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';

const DAILY_LIMIT = 3;

Deno.serve(async (req) => {
  if (req.headers.get('x-dispatch-secret') !== Deno.env.get('PUSH_DISPATCH_SECRET')) {
    return new Response('forbidden', { status: 403 });
  }
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data: pending } = await supabase
    .from('notifications')
    .select('id, user_id, title, body, link, type')
    .is('pushed_at', null)
    .is('read_at', null)
    .gte('created_at', since)
    .limit(500);

  let sent = 0;
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  for (const n of pending ?? []) {
    const { data: profile } = await supabase.from('profiles').select('notification_prefs').eq('id', n.user_id).maybeSingle();
    const prefs = (profile?.notification_prefs ?? {}) as { push?: boolean };
    const mark = () => supabase.from('notifications').update({ pushed_at: new Date().toISOString() }).eq('id', n.id);
    if (!prefs.push) {
      await mark();
      continue;
    }
    const { count } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', n.user_id).gte('pushed_at', startOfDay.toISOString()).not('pushed_at', 'is', null);
    if ((count ?? 0) >= DAILY_LIMIT) {
      await mark();
      continue;
    }
    const { data: subs } = await supabase.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', n.user_id);
    for (const sub of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify({ title: n.title, body: n.body, link: n.link, tag: n.type }));
        sent += 1;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
      }
    }
    await mark();
  }
  return Response.json({ sent });
});
