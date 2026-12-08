-- Run ONLY after the push-dispatch Edge Function is deployed with its secrets (see
-- supabase/functions/push-dispatch/index.ts). Replace the placeholder first.
create extension if not exists pg_net;
select cron.schedule(
  'studyfit-push-dispatch',
  '*/5 * * * *',
  $$ select net.http_post(
       url := 'https://dvufdyrhdpdmzrbotgoz.supabase.co/functions/v1/push-dispatch',
       headers := jsonb_build_object('x-dispatch-secret', '<PUSH_DISPATCH_SECRET>', 'Content-Type', 'application/json'),
       body := '{}'::jsonb
     ) $$
);
