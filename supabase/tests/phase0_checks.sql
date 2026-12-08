-- ============================================================================
--  StudyFit Phase 0 checks: server-verified sessions and squad feed posts.
--
--  Run in the Supabase SQL editor (or via the MCP execute_sql tool). Everything
--  happens inside one transaction that ALWAYS rolls back: a temporary student
--  is created, tested and discarded. No real data is touched or kept.
--
--  The result is reported as an error message on purpose (that is what forces
--  the rollback). Look for "PHASE 0 CHECKS: n/n passed".
-- ============================================================================
do $checks$
declare
  v_uid    uuid := gen_random_uuid();
  d1       timestamptz := ((date_trunc('day', now() at time zone 'Asia/Kolkata') - interval '1 day') at time zone 'Asia/Kolkata');
  d2       timestamptz := d1 - interval '1 day';
  d3       timestamptz := d1 - interval '2 days';
  y        date := (now() at time zone 'Asia/Kolkata')::date - 1;
  r        public.study_sessions;
  f        public.activity_feed;
  n        integer;
  tz       text;
  passed   integer := 0;
  total    integer := 0;
  failures text := '';
  locked   text;
begin
  -- Temporary student (allowed by the school-domain sign-up gate), goal 60 min.
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (v_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'phase0-check-' || left(v_uid::text, 8) || '@podarinternationalschool.com',
          '{"display_name":"Phase 0 Check"}', now(), now());
  update public.profiles set daily_focus_goal = 60, timezone = 'Asia/Kolkata' where id = v_uid;

  -- Anonymous visitors cannot call the write functions.
  perform set_config('role', 'anon', true);
  total := total + 1;
  begin
    perform public.log_study_session(gen_random_uuid(), '0625', null, 'warmup', 25, 25, d1 + interval '1 hour', d1 + interval '85 minutes');
    failures := failures || E'\n  FAIL anon can log sessions';
  exception when others then
    if sqlstate = '42501' then passed := passed + 1; else failures := failures || E'\n  FAIL anon: ' || sqlstate; end if;
  end;

  -- Act as the temporary student from here on.
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- 1. Timer session with Focus Lock, debrief and a first score of 60.
  r := public.log_study_session('00000000-0000-4000-8000-000000000001', '0625', '0625-4.1', 'drill', 45, 45,
         d1 + interval '9 hours', d1 + interval '9 hours 45 minutes', 'timer', null, true, 0, true, 'amber', 60,
         array['calculation_slip', 'not_a_tag']);
  total := total + 1;
  if r.actual_minutes = 45 and r.xp_earned = 95 and r.focus_lock and r.debrief_completed
     and r.mark_loss_tags = array['calculation_slip'] and r.session_date = y then passed := passed + 1;
  else failures := failures || format(E'\n  FAIL timer session: min=%s xp=%s lock=%s debrief=%s tags=%s date=%s',
         r.actual_minutes, r.xp_earned, r.focus_lock, r.debrief_completed, r.mark_loss_tags, r.session_date); end if;

  -- 2. A retried request returns the saved row unchanged.
  r := public.log_study_session('00000000-0000-4000-8000-000000000001', '0625', null, 'drill', 99, 99,
         d1 + interval '9 hours', d1 + interval '9 hours 45 minutes');
  total := total + 1;
  if r.actual_minutes = 45 and r.xp_earned = 95 then passed := passed + 1;
  else failures := failures || E'\n  FAIL idempotent retry'; end if;

  -- 3. Overlapping sessions are refused.
  total := total + 1;
  begin
    perform public.log_study_session(gen_random_uuid(), '0625', null, 'warmup', 25, 25, d1 + interval '9 hours 30 minutes', d1 + interval '10 hours');
    failures := failures || E'\n  FAIL overlap accepted';
  exception when others then
    if sqlstate = 'P0001' then passed := passed + 1; else failures := failures || E'\n  FAIL overlap: ' || sqlstate; end if;
  end;

  -- 4. Claimed minutes can't exceed the wall-clock window.
  r := public.log_study_session(gen_random_uuid(), '0620', null, 'drill', 240, 240, d1 + interval '11 hours', d1 + interval '11 hours 30 minutes');
  total := total + 1;
  if r.actual_minutes = 30 and r.xp_earned = 30 then passed := passed + 1;
  else failures := failures || format(E'\n  FAIL inflated minutes kept: %s', r.actual_minutes); end if;

  -- 5. Sessions can't end in the future.
  total := total + 1;
  begin
    perform public.log_study_session(gen_random_uuid(), '0620', null, 'drill', 45, 45, now() + interval '1 hour', now() + interval '2 hours');
    failures := failures || E'\n  FAIL future session accepted';
  exception when others then
    if sqlstate = '22023' then passed := passed + 1; else failures := failures || E'\n  FAIL future: ' || sqlstate; end if;
  end;

  -- 6. Manual logs cap at 180 min, can't claim Focus Lock, and a debrief needs a rating.
  r := public.log_study_session('00000000-0000-4000-8000-000000000006', '0580', null, 'match', 240, 240,
         d1 + interval '12 hours', d1 + interval '16 hours', 'manual', null, true, 0, true, null, 99, array['time_pressure']);
  total := total + 1;
  if r.actual_minutes = 180 and not r.focus_lock and not r.debrief_completed and r.paper_score is null then passed := passed + 1;
  else failures := failures || format(E'\n  FAIL manual log: min=%s lock=%s debrief=%s score=%s', r.actual_minutes, r.focus_lock, r.debrief_completed, r.paper_score); end if;

  -- 7. Focus Lock needs at least 10 minutes.
  r := public.log_study_session(gen_random_uuid(), '0625', null, 'warmup', 5, 5, d1 + interval '16 hours 10 minutes', d1 + interval '16 hours 15 minutes', 'timer', null, true, 0);
  total := total + 1;
  if not r.focus_lock and r.xp_earned = 5 then passed := passed + 1;
  else failures := failures || E'\n  FAIL short Focus Lock honoured'; end if;

  -- 8. Unknown subjects are refused by the table constraint.
  total := total + 1;
  begin
    perform public.log_study_session(gen_random_uuid(), '9999', null, 'warmup', 5, 5, d1 + interval '16 hours 20 minutes', d1 + interval '16 hours 25 minutes');
    failures := failures || E'\n  FAIL unknown subject accepted';
  exception when others then
    if sqlstate = '23514' then passed := passed + 1; else failures := failures || E'\n  FAIL subject: ' || sqlstate; end if;
  end;

  -- 9. A task id that isn't yours is dropped.
  r := public.log_study_session(gen_random_uuid(), '0625', null, 'warmup', 10, 10, d1 + interval '16 hours 30 minutes', d1 + interval '16 hours 40 minutes', 'timer', gen_random_uuid());
  total := total + 1;
  if r.task_id is null then passed := passed + 1; else failures := failures || E'\n  FAIL foreign task kept'; end if;

  -- 10. Personal records: the first score isn't a PR; 72.5 after 60 is.
  r := public.log_study_session('00000000-0000-4000-8000-000000000010', '0625', null, 'warmup', 25, 25,
         d1 + interval '17 hours', d1 + interval '17 hours 25 minutes', 'timer', null, false, 0, true, 'green', 72.5);
  total := total + 1;
  begin
    perform public.post_activity('pr', '00000000-0000-4000-8000-000000000001');
    failures := failures || E'\n  FAIL first score posted as PR';
  exception when others then passed := passed + 1;
  end;
  f := public.post_activity('pr', '00000000-0000-4000-8000-000000000010');
  total := total + 1;
  if (f.meta ->> 'score')::numeric = 72.5 and f.meta ->> 'subject' = '0625' then passed := passed + 1;
  else failures := failures || format(E'\n  FAIL PR meta %s', f.meta); end if;

  -- 11. Match Sim posts need a 60+ minute Match Sim; retries don't duplicate.
  f := public.post_activity('match_sim', '00000000-0000-4000-8000-000000000006');
  f := public.post_activity('match_sim', '00000000-0000-4000-8000-000000000006');
  select count(*) into n from public.activity_feed where user_id = v_uid and kind = 'match_sim';
  total := total + 1;
  if n = 1 and (f.meta ->> 'minutes')::integer = 180 then passed := passed + 1;
  else failures := failures || format(E'\n  FAIL match sim rows=%s meta=%s', n, f.meta); end if;
  total := total + 1;
  begin
    perform public.post_activity('match_sim', '00000000-0000-4000-8000-000000000001');
    failures := failures || E'\n  FAIL drill posted as Match Sim';
  exception when others then passed := passed + 1;
  end;

  -- 12. "All 3 rings closed" needs the check-in too, then posts once.
  total := total + 1;
  begin
    perform public.post_activity('rings_closed', null, y);
    failures := failures || E'\n  FAIL rings posted without wellness';
  exception when others then passed := passed + 1;
  end;
  insert into public.wellness_logs (user_id, log_date, sleep_hours, stress, hydration_glasses, recovery_breaks, checked_in_at)
  values (v_uid, y, 8, 2, 6, 2, now());
  f := public.post_activity('rings_closed', null, y);
  f := public.post_activity('rings_closed', null, y);
  select count(*) into n from public.activity_feed where user_id = v_uid and kind = 'rings_closed';
  total := total + 1;
  if n = 1 and f.meta ->> 'date' = y::text then passed := passed + 1;
  else failures := failures || format(E'\n  FAIL rings rows=%s meta=%s', n, f.meta); end if;
  total := total + 1;
  begin
    perform public.post_activity('rings_closed', null, y - 1);
    failures := failures || E'\n  FAIL rings posted for an old day';
  exception when others then passed := passed + 1;
  end;

  -- 13. Daily cap: yesterday has 295 min; 240 more fits, the next clamps to 185, then it's full.
  r := public.log_study_session(gen_random_uuid(), '0610', null, 'match', 240, 240, d1 + interval '1 hour', d1 + interval '5 hours');
  r := public.log_study_session(gen_random_uuid(), '0610', null, 'match', 240, 240, d1 + interval '18 hours', d1 + interval '22 hours');
  total := total + 1;
  if r.actual_minutes = 185 then passed := passed + 1;
  else failures := failures || format(E'\n  FAIL daily cap clamp: %s', r.actual_minutes); end if;
  total := total + 1;
  begin
    perform public.log_study_session(gen_random_uuid(), '0610', null, 'drill', 45, 45, d1 + interval '22 hours', d1 + interval '23 hours');
    failures := failures || E'\n  FAIL over daily cap accepted';
  exception when others then
    if sqlstate = 'P0001' then passed := passed + 1; else failures := failures || E'\n  FAIL cap: ' || sqlstate; end if;
  end;

  -- 14. Streaks are computed server-side (3 closed days ending yesterday), once per day.
  r := public.log_study_session(gen_random_uuid(), '0625', null, 'drill', 90, 90, d3 + interval '10 hours', d3 + interval '11 hours 30 minutes');
  r := public.log_study_session(gen_random_uuid(), '0625', null, 'drill', 90, 90, d2 + interval '10 hours', d2 + interval '11 hours 30 minutes');
  f := public.post_activity('streak');
  f := public.post_activity('streak');
  select count(*) into n from public.activity_feed where user_id = v_uid and kind = 'streak';
  total := total + 1;
  if n = 1 and (f.meta ->> 'streak')::integer = 3 then passed := passed + 1;
  else failures := failures || format(E'\n  FAIL streak rows=%s meta=%s', n, f.meta); end if;

  -- 15. joined_squad is only written by join_squad().
  total := total + 1;
  begin
    perform public.post_activity('joined_squad');
    failures := failures || E'\n  FAIL joined_squad posted directly';
  exception when others then
    if sqlstate = '42501' then passed := passed + 1; else failures := failures || E'\n  FAIL joined_squad: ' || sqlstate; end if;
  end;

  -- 16. Time zones: unknown names are ignored, real ones are saved.
  update public.profiles set timezone = 'Mars/Olympus' where id = v_uid;
  select p.timezone into tz from public.profiles p where p.id = v_uid;
  total := total + 1;
  if tz = 'Asia/Kolkata' then passed := passed + 1; else failures := failures || E'\n  FAIL invalid time zone saved: ' || tz; end if;
  update public.profiles set timezone = 'Asia/Dubai' where id = v_uid;
  select p.timezone into tz from public.profiles p where p.id = v_uid;
  total := total + 1;
  if tz = 'Asia/Dubai' then passed := passed + 1; else failures := failures || E'\n  FAIL valid time zone not saved: ' || tz; end if;

  -- 17. Students only see their own sessions (10 were saved above).
  select count(*) into n from public.study_sessions;
  total := total + 1;
  if n = 10 then passed := passed + 1; else failures := failures || format(E'\n  FAIL visible sessions: %s (expected 10)', n); end if;

  -- 18. Private helpers are not reachable by students.
  total := total + 1;
  begin
    perform private.user_timezone(v_uid);
    failures := failures || E'\n  FAIL private schema reachable';
  exception when others then
    if sqlstate = '42501' then passed := passed + 1; else failures := failures || E'\n  FAIL private: ' || sqlstate; end if;
  end;

  -- Lock-down status (informational): direct inserts are blocked after phase0_lockdown.
  begin
    insert into public.study_sessions (user_id, subject, intensity, planned_minutes, actual_minutes, started_at, ended_at, session_date, xp_earned)
    values (v_uid, '0625', 'warmup', 25, 600, d2 + interval '20 hours', d2 + interval '21 hours', y - 1, 10000);
    locked := 'NOT YET (apply pending/phase0_lockdown.sql after deploying the new app)';
  exception when others then
    locked := 'yes (' || sqlstate || ')';
  end;

  raise exception '%', format(E'PHASE 0 CHECKS: %s/%s passed%s\nDirect inserts blocked: %s\n(All changes rolled back.)',
    passed, total, case when failures = '' then '' else failures end, locked);
end
$checks$;
