-- ============================================================================
--  StudyFit Phase 0 (part 1 of 2): expand
--  Server-verified session logging and squad feed posts, faster RLS, missing
--  foreign-key indexes, and a per-user time zone.
--
--  Safe to apply while the previous app version is live: direct inserts into
--  study_sessions / activity_feed keep working until part 2 (lock-down) runs.
-- ============================================================================

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. Profile time zone (defines "today" for server-side checks)
-- ----------------------------------------------------------------------------
alter table public.profiles add column if not exists timezone text not null default 'Asia/Kolkata';

create or replace function private.normalise_profile_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.timezone is null
     or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = new.timezone) then
    new.timezone := case when tg_op = 'UPDATE' then coalesce(old.timezone, 'Asia/Kolkata') else 'Asia/Kolkata' end;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_timezone_check on public.profiles;
create trigger profiles_timezone_check
  before insert or update of timezone on public.profiles
  for each row execute function private.normalise_profile_timezone();

-- ----------------------------------------------------------------------------
-- 2. Private helpers (not reachable through the API)
-- ----------------------------------------------------------------------------
create or replace function private.user_timezone(p_uid uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce((select p.timezone from public.profiles p where p.id = p_uid), 'Asia/Kolkata');
$$;

-- Rings for one user and day. Mirrors lib/metrics.ts computeDayStats() and the
-- daily logic inside get_squad_leaderboard().
create or replace function private.day_rings(p_uid uuid, p_day date)
returns table (
  focus_minutes integer,
  focus_goal    integer,
  debriefs      integer,
  syllabus_goal integer,
  wellness      numeric,
  rings         integer
)
language sql
stable
set search_path = ''
as $$
  with prof as (
    select coalesce((select p.daily_focus_goal from public.profiles p where p.id = p_uid), 90) as goal
  ),
  sess as (
    select coalesce(sum(s.actual_minutes), 0)::integer as minutes,
           (count(*) filter (where s.debrief_completed))::integer as debriefs
    from public.study_sessions s
    where s.user_id = p_uid and s.session_date = p_day
  ),
  well as (
    select w.sleep_hours, w.stress, w.hydration_glasses, w.recovery_breaks
    from public.wellness_logs w
    where w.user_id = p_uid and w.log_date = p_day
  ),
  calc as (
    select sess.minutes,
           sess.debriefs,
           case when well.sleep_hours < 6 or well.stress >= 4
                then greatest(15, (round(prof.goal * 0.75 / 5.0) * 5)::integer)
                else prof.goal end as fgoal,
           greatest(2, least(4, round(prof.goal / 30.0)::integer)) as sgoal,
           public.wellness_score(well.sleep_hours, well.stress, well.hydration_glasses, well.recovery_breaks) as wscore
    from prof
    cross join sess
    left join well on true
  )
  select calc.minutes,
         calc.fgoal,
         calc.debriefs,
         calc.sgoal,
         coalesce(calc.wscore, 0),
         ((calc.minutes >= calc.fgoal)::integer
          + (calc.debriefs >= calc.sgoal)::integer
          + (coalesce(calc.wscore, 0) >= 80)::integer)
  from calc;
$$;

-- Consecutive days with the Focus ring closed, ending today (or yesterday if
-- today is still open). Mirrors lib/metrics.ts computeStreak().
create or replace function private.focus_streak(p_uid uuid, p_today date)
returns integer
language sql
stable
set search_path = ''
as $$
  with prof as (
    select coalesce((select p.daily_focus_goal from public.profiles p where p.id = p_uid), 90) as goal
  ),
  days as (
    select (p_today - g.n) as day from generate_series(0, 400) as g(n)
  ),
  sess as (
    select s.session_date as day, sum(s.actual_minutes)::integer as minutes
    from public.study_sessions s
    where s.user_id = p_uid and s.session_date between p_today - 400 and p_today
    group by s.session_date
  ),
  well as (
    select w.log_date as day, w.sleep_hours, w.stress
    from public.wellness_logs w
    where w.user_id = p_uid and w.log_date between p_today - 400 and p_today
  ),
  closed as (
    select d.day,
           coalesce(sess.minutes, 0) >=
             (case when well.sleep_hours < 6 or well.stress >= 4
                   then greatest(15, (round(prof.goal * 0.75 / 5.0) * 5)::integer)
                   else prof.goal end) as focus_closed
    from days d
    cross join prof
    left join sess on sess.day = d.day
    left join well on well.day = d.day
  ),
  anchor as (
    select case when bool_or(c.focus_closed and c.day = p_today) then p_today else p_today - 1 end as a
    from closed c
  )
  select greatest(
           0,
           (select a from anchor)
           - coalesce(
               (select max(c.day) from closed c where c.day <= (select a from anchor) and not c.focus_closed),
               p_today - 401
             )
         )::integer;
$$;

revoke all on function private.normalise_profile_timezone() from public, anon, authenticated;
revoke all on function private.user_timezone(uuid)           from public, anon, authenticated;
revoke all on function private.day_rings(uuid, date)         from public, anon, authenticated;
revoke all on function private.focus_streak(uuid, date)      from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. log_study_session: the only way sessions are saved (after part 2)
-- ----------------------------------------------------------------------------
-- The server decides what counts:
--   • minutes can't exceed the wall-clock time between start and end
--   • timer sessions can't exceed their planned length; manual logs cap at 180
--   • no overlapping sessions; at most 720 minutes per day
--   • Focus Lock needs 10+ minutes; a debrief needs a confidence rating
--   • session_date comes from the end time in the student's time zone
--   • XP is computed here (1/min + 25 debrief + 25 unbroken Focus Lock)
-- Idempotent on p_id, so a retried request returns the saved row.
create or replace function public.log_study_session(
  p_id                uuid,
  p_subject           text,
  p_topic_id          text,
  p_intensity         text,
  p_planned_minutes   integer,
  p_actual_minutes    integer,
  p_started_at        timestamptz,
  p_ended_at          timestamptz,
  p_source            text    default 'timer',
  p_task_id           uuid    default null,
  p_focus_lock        boolean default false,
  p_distraction_count integer default 0,
  p_debrief_completed boolean default false,
  p_confidence        text    default null,
  p_paper_score       numeric default null,
  p_mark_loss_tags    text[]  default '{}'
)
returns public.study_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_daily_cap    constant integer := 720;
  c_manual_cap   constant integer := 180;
  c_lock_minutes constant integer := 10;
  c_tags         constant text[]  := array['forgot_formula','misread_command_word','calculation_slip','time_pressure'];
  v_uid      uuid := auth.uid();
  v_existing public.study_sessions;
  v_row      public.study_sessions;
  v_source   text := case when p_source = 'manual' then 'manual' else 'timer' end;
  v_day      date;
  v_planned  integer;
  v_wall     integer;
  v_actual   integer;
  v_used     integer;
  v_distract integer;
  v_lock     boolean;
  v_debrief  boolean;
  v_conf     text;
  v_score    numeric;
  v_tags     text[];
  v_topic    text;
  v_task     uuid;
  v_xp       integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_id is null then
    raise exception 'Missing session id' using errcode = '22023';
  end if;

  -- One writer per student at a time, so the overlap and daily-cap checks hold.
  perform pg_advisory_xact_lock(hashtextextended('study_sessions:' || v_uid::text, 0));

  select * into v_existing from public.study_sessions s where s.id = p_id;
  if found then
    if v_existing.user_id = v_uid then
      return v_existing;
    end if;
    raise exception 'Session id already in use' using errcode = '23505';
  end if;

  if p_started_at is null or p_ended_at is null or p_started_at >= p_ended_at then
    raise exception 'Invalid session times' using errcode = '22023';
  end if;
  if p_ended_at > now() + interval '1 minute' then
    raise exception 'Session end time is in the future' using errcode = '22023';
  end if;
  if p_ended_at < now() - interval '7 days' then
    raise exception 'Sessions older than 7 days cannot be logged' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.study_sessions s
    where s.user_id = v_uid and s.started_at < p_ended_at and s.ended_at > p_started_at
  ) then
    raise exception 'This overlaps a session you already logged' using errcode = 'P0001';
  end if;

  v_day     := (p_ended_at at time zone private.user_timezone(v_uid))::date;
  v_planned := least(240, greatest(1, coalesce(p_planned_minutes, 1)));
  v_wall    := round(extract(epoch from (p_ended_at - p_started_at)) / 60.0)::integer;
  v_actual  := least(greatest(coalesce(p_actual_minutes, 0), 0), v_wall);
  if v_source = 'timer' then
    v_actual := least(v_actual, v_planned);
  else
    v_actual := least(v_actual, c_manual_cap);
  end if;

  select coalesce(sum(s.actual_minutes), 0)::integer into v_used
  from public.study_sessions s
  where s.user_id = v_uid and s.session_date = v_day;
  if v_used >= c_daily_cap then
    raise exception 'Daily limit reached: 12 hours are already logged for this day' using errcode = 'P0001';
  end if;
  v_actual := least(v_actual, c_daily_cap - v_used);
  if v_actual < 1 then
    raise exception 'Session is too short to log' using errcode = '22023';
  end if;

  v_distract := least(999, greatest(0, coalesce(p_distraction_count, 0)));
  v_lock     := coalesce(p_focus_lock, false) and v_source = 'timer' and v_actual >= c_lock_minutes;
  v_debrief  := coalesce(p_debrief_completed, false) and coalesce(p_confidence in ('red','amber','green'), false);
  v_conf     := case when v_debrief then p_confidence end;
  v_score    := case when v_debrief and p_paper_score is not null
                     then least(100, greatest(0, round(p_paper_score, 2))) end;
  v_tags     := case when v_debrief
                     then array(select distinct t from unnest(coalesce(p_mark_loss_tags, '{}'::text[])) as t where t = any (c_tags))
                     else '{}'::text[] end;
  v_topic    := nullif(left(btrim(coalesce(p_topic_id, '')), 64), '');
  if p_task_id is not null and exists (
    select 1 from public.cycle_test_tasks t where t.id = p_task_id and t.user_id = v_uid
  ) then
    v_task := p_task_id;
  end if;
  v_xp := v_actual
          + case when v_debrief then 25 else 0 end
          + case when v_lock and v_distract = 0 then 25 else 0 end;

  insert into public.study_sessions (
    id, user_id, subject, topic_id, intensity, planned_minutes, actual_minutes,
    started_at, ended_at, session_date, confidence, paper_score, mark_loss_tags,
    debrief_completed, xp_earned, task_id, source, focus_lock, distraction_count
  ) values (
    p_id, v_uid, p_subject, v_topic, p_intensity, v_planned, v_actual,
    p_started_at, p_ended_at, v_day, v_conf, v_score, v_tags,
    v_debrief, v_xp, v_task, v_source, v_lock, v_distract
  )
  returning * into v_row;

  return v_row;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. post_activity: squad feed posts the server can prove
-- ----------------------------------------------------------------------------
--   rings_closed      p_date (today or yesterday): all 3 rings closed that day
--   streak            server-computed Focus streak of 3+ days (1 per day)
--   pr                p_ref = session: paper score beats every earlier score
--   match_sim         p_ref = session: a Match Sim of 60+ minutes
--   cycle_test_ready  p_ref = cycle test: every task completed
-- joined_squad is only written by join_squad(). Duplicates return the
-- existing post; unprovable claims raise 'not_verified'.
create or replace function public.post_activity(
  p_kind text,
  p_ref  uuid default null,
  p_date date default null
)
returns public.activity_feed
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_tz      text;
  v_today   date;
  v_day     date;
  v_meta    jsonb;
  v_row     public.activity_feed;
  v_session public.study_sessions;
  v_test    public.cycle_tests;
  v_prev    numeric;
  v_rings   integer;
  v_streak  integer;
  v_total   integer;
  v_done    integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('activity_feed:' || v_uid::text, 0));

  v_tz    := private.user_timezone(v_uid);
  v_today := (now() at time zone v_tz)::date;

  if p_kind = 'rings_closed' then
    v_day := coalesce(p_date, v_today);
    if v_day < v_today - 1 or v_day > v_today then
      raise exception 'not_verified: rings can only be shared for today or yesterday' using errcode = 'P0001';
    end if;
    select a.* into v_row from public.activity_feed a
    where a.user_id = v_uid and a.kind = 'rings_closed' and a.meta ->> 'date' = v_day::text
    limit 1;
    if found then return v_row; end if;
    select r.rings into v_rings from private.day_rings(v_uid, v_day) r;
    if coalesce(v_rings, 0) < 3 then
      raise exception 'not_verified: all three rings are not closed' using errcode = 'P0001';
    end if;
    v_meta := jsonb_build_object('date', v_day);

  elsif p_kind = 'streak' then
    select a.* into v_row from public.activity_feed a
    where a.user_id = v_uid and a.kind = 'streak' and (a.created_at at time zone v_tz)::date = v_today
    limit 1;
    if found then return v_row; end if;
    v_streak := private.focus_streak(v_uid, v_today);
    if v_streak < 3 then
      raise exception 'not_verified: streak is shorter than 3 days' using errcode = 'P0001';
    end if;
    v_meta := jsonb_build_object('streak', v_streak);

  elsif p_kind in ('pr', 'match_sim') then
    if p_ref is null then
      raise exception 'not_verified: missing session' using errcode = 'P0001';
    end if;
    select a.* into v_row from public.activity_feed a
    where a.user_id = v_uid and a.kind = p_kind and a.meta ->> 'sessionId' = p_ref::text
    limit 1;
    if found then return v_row; end if;
    select s.* into v_session from public.study_sessions s where s.id = p_ref and s.user_id = v_uid;
    if not found then
      raise exception 'not_verified: session not found' using errcode = 'P0001';
    end if;
    if p_kind = 'pr' then
      if v_session.paper_score is null then
        raise exception 'not_verified: no paper score' using errcode = 'P0001';
      end if;
      select max(s.paper_score) into v_prev from public.study_sessions s
      where s.user_id = v_uid and s.subject = v_session.subject and s.id <> v_session.id
        and s.paper_score is not null and s.started_at < v_session.started_at;
      if v_prev is null or v_session.paper_score <= v_prev then
        raise exception 'not_verified: not a personal record' using errcode = 'P0001';
      end if;
      v_meta := jsonb_build_object('subject', v_session.subject, 'score', v_session.paper_score, 'sessionId', v_session.id);
    else
      if v_session.intensity <> 'match' or v_session.actual_minutes < 60 then
        raise exception 'not_verified: not a 60+ minute Match Sim' using errcode = 'P0001';
      end if;
      v_meta := jsonb_build_object('subject', v_session.subject, 'minutes', v_session.actual_minutes, 'sessionId', v_session.id);
    end if;

  elsif p_kind = 'cycle_test_ready' then
    if p_ref is null then
      raise exception 'not_verified: missing cycle test' using errcode = 'P0001';
    end if;
    select a.* into v_row from public.activity_feed a
    where a.user_id = v_uid and a.kind = 'cycle_test_ready' and a.meta ->> 'testId' = p_ref::text
    limit 1;
    if found then return v_row; end if;
    select t.* into v_test from public.cycle_tests t where t.id = p_ref and t.user_id = v_uid;
    if not found then
      raise exception 'not_verified: cycle test not found' using errcode = 'P0001';
    end if;
    select count(*)::integer, (count(*) filter (where k.completed))::integer into v_total, v_done
    from public.cycle_test_tasks k where k.cycle_test_id = v_test.id and k.user_id = v_uid;
    if v_total = 0 or v_done < v_total then
      raise exception 'not_verified: plan has unfinished tasks' using errcode = 'P0001';
    end if;
    v_meta := jsonb_build_object(
      'testName', coalesce(nullif(btrim(split_part(v_test.name, ':', 1)), ''), 'Cycle Test'),
      'testId', v_test.id
    );

  else
    raise exception 'This activity type cannot be posted directly' using errcode = '42501';
  end if;

  insert into public.activity_feed (user_id, kind, meta)
  values (v_uid, p_kind, v_meta)
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.log_study_session(uuid, text, text, text, integer, integer, timestamptz, timestamptz, text, uuid, boolean, integer, boolean, text, numeric, text[]) from public, anon;
revoke all on function public.post_activity(text, uuid, date) from public, anon;
grant execute on function public.log_study_session(uuid, text, text, text, integer, integer, timestamptz, timestamptz, text, uuid, boolean, integer, boolean, text, numeric, text[]) to authenticated;
grant execute on function public.post_activity(text, uuid, date) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Missing foreign-key indexes (+ one for the overlap check)
-- ----------------------------------------------------------------------------
create index if not exists activity_kudos_user_idx       on public.activity_kudos (user_id);
create index if not exists squads_created_by_idx         on public.squads (created_by);
create index if not exists study_sessions_task_idx       on public.study_sessions (task_id);
create index if not exists study_sessions_user_start_idx on public.study_sessions (user_id, started_at);

-- ----------------------------------------------------------------------------
-- 6. RLS: evaluate auth.uid() once per query instead of once per row
-- ----------------------------------------------------------------------------
drop policy if exists profiles_select_self_or_squadmates on public.profiles;
create policy profiles_select_self_or_squadmates on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1 from public.squad_members sm
      where sm.user_id = profiles.id
        and sm.status = 'accepted'
        and public.is_squad_member(sm.squad_id)
    )
  );

drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists squads_update_owner on public.squads;
create policy squads_update_owner on public.squads
  for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));

drop policy if exists squad_members_select on public.squad_members;
create policy squad_members_select on public.squad_members
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_squad_member(squad_id));

drop policy if exists squad_members_delete_self on public.squad_members;
create policy squad_members_delete_self on public.squad_members
  for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists wellness_logs_owner on public.wellness_logs;
create policy wellness_logs_owner on public.wellness_logs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists topic_mastery_owner on public.topic_mastery;
create policy topic_mastery_owner on public.topic_mastery
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists cycle_tests_owner on public.cycle_tests;
create policy cycle_tests_owner on public.cycle_tests
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists cycle_test_tasks_owner on public.cycle_test_tasks;
create policy cycle_test_tasks_owner on public.cycle_test_tasks
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.cycle_tests ct
      where ct.id = cycle_test_id and ct.user_id = (select auth.uid())
    )
  );

drop policy if exists exam_schedules_owner on public.exam_schedules;
create policy exam_schedules_owner on public.exam_schedules
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Temporary: the previous app still inserts directly. Part 2 replaces this
-- with read/delete-only policies.
drop policy if exists study_sessions_owner on public.study_sessions;
create policy study_sessions_owner on public.study_sessions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists activity_feed_select on public.activity_feed;
create policy activity_feed_select on public.activity_feed
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.squad_members sm
      where sm.user_id = activity_feed.user_id
        and sm.status = 'accepted'
        and public.is_squad_member(sm.squad_id)
    )
  );

-- Temporary: removed in part 2.
drop policy if exists activity_feed_insert_self on public.activity_feed;
create policy activity_feed_insert_self on public.activity_feed
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists activity_feed_delete_self on public.activity_feed;
create policy activity_feed_delete_self on public.activity_feed
  for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists activity_kudos_insert_self on public.activity_kudos;
create policy activity_kudos_insert_self on public.activity_kudos
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.activity_feed a where a.id = activity_id)
  );

drop policy if exists activity_kudos_delete_self on public.activity_kudos;
create policy activity_kudos_delete_self on public.activity_kudos
  for delete to authenticated
  using (user_id = (select auth.uid()));
