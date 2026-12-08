-- ============================================================================
--  STUDYFIT — Supabase schema
--  Cambridge IGCSE training app: rings, cycle tests, exams, wellness, squads.
--
--  Run this whole file once in the Supabase SQL editor (Dashboard → SQL → New
--  query → paste → Run). It is idempotent: re-running it upgrades functions
--  and policies in place without dropping data.
--
--  Privacy model
--    • wellness_logs, topic_mastery, cycle_tests, cycle_test_tasks,
--      exam_schedules and study_sessions are visible ONLY to their owner.
--    • profiles and activity_feed are visible to the owner and to users who
--      share an accepted squad with them.
--    • Squadmates never see raw sessions or vitals. The leaderboard is served
--      by a SECURITY DEFINER function that returns aggregates only.
--    • Study sessions and squad feed posts are written only through
--      server-verified functions (log_study_session, post_activity), so
--      minutes, XP and milestones can't be inflated from the browser.
-- ============================================================================

create extension if not exists pgcrypto;

-- Helpers that must never be reachable through the API live in this schema.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 0. Shared helpers
-- ----------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. Sign-up gating (school email domains and/or access codes)
--    Leave both tables empty for open sign-up.
--      insert into public.school_domains (domain) values ('myschool.edu.in');
--      insert into public.access_codes (code, label, max_uses)
--        values ('STUDYFIT-2027', 'Year 10 launch', 200);
-- ----------------------------------------------------------------------------

create table if not exists public.school_domains (
  domain     text primary key check (domain = lower(domain) and domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  created_at timestamptz not null default now()
);

create table if not exists public.access_codes (
  code       text primary key check (code = upper(code) and char_length(code) between 4 and 32),
  label      text,
  max_uses   integer check (max_uses is null or max_uses > 0),
  uses       integer not null default 0,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.school_domains enable row level security;
alter table public.access_codes  enable row level security;
-- No policies on purpose: only the dashboard / service role can manage these.

-- 1.1 Who may sign up ---------------------------------------------------------
-- Re-applied on every run. Students signing up with an address at a listed
-- domain (or any sub-domain of it) are let in; everyone else needs an access
-- code from the access_codes table. Delete the row below to open sign-up to a
-- different school, or add more rows for additional domains.
insert into public.school_domains (domain) values
  ('podarinternationalschool.com')
on conflict (domain) do nothing;

create or replace function public.enforce_signup_policy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_domain text := lower(split_part(coalesce(new.email, ''), '@', 2));
  v_code   text := upper(btrim(coalesce(new.raw_user_meta_data ->> 'access_code', '')));
  v_ok     boolean := false;
begin
  if not exists (select 1 from public.school_domains)
     and not exists (select 1 from public.access_codes) then
    return new; -- open sign-up
  end if;

  if v_domain <> '' and exists (
    select 1 from public.school_domains d
    where v_domain = d.domain or v_domain like ('%.' || d.domain)
  ) then
    return new;
  end if;

  if v_code <> '' then
    update public.access_codes
       set uses = uses + 1
     where code = v_code
       and (expires_at is null or expires_at > now())
       and (max_uses is null or uses < max_uses)
    returning true into v_ok;
    if v_ok then
      return new;
    end if;
  end if;

  raise exception 'StudyFit sign-ups are limited to school email domains or a valid access code.'
    using errcode = 'P0001';
end;
$$;

drop trigger if exists enforce_signup_policy on auth.users;
create trigger enforce_signup_policy
  before insert on auth.users
  for each row execute function public.enforce_signup_policy();

-- ----------------------------------------------------------------------------
-- 2. Tables
-- ----------------------------------------------------------------------------

-- 2.1 profiles ---------------------------------------------------------------
create table if not exists public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  display_name     text not null default 'Student' check (char_length(display_name) between 1 and 40),
  avatar_color     text not null default '#3B82F6' check (avatar_color ~ '^#[0-9A-Fa-f]{6}$'),
  subjects         text[] not null default '{}',   -- allowed codes: see 2.12
  exam_series      text not null default 'may_june' check (exam_series in ('feb_march','may_june','oct_nov')),
  exam_year        integer check (exam_year between 2020 and 2100),
  daily_focus_goal integer not null default 90 check (daily_focus_goal between 15 and 480),
  theme            text not null default 'dark' check (theme in ('dark','light')),
  onboarded        boolean not null default false,
  timezone         text not null default 'Asia/Kolkata',  -- IANA zone; defines "today" server-side
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Time zone (Phase 0): added in place for projects created before it existed.
-- Unknown zone names are ignored (the previous value, or Asia/Kolkata, is kept).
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

-- Auto-create a profile row for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Student'
  );
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(v_name, 40))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2.2 squads -----------------------------------------------------------------
create table if not exists public.squads (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 40),
  invite_code text not null unique check (invite_code ~ '^[A-Z0-9]{6}$'),
  created_by  uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now()
);

create index if not exists squads_created_by_idx on public.squads (created_by);

-- 2.3 squad_members ----------------------------------------------------------
create table if not exists public.squad_members (
  squad_id  uuid not null references public.squads (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  role      text not null default 'member' check (role in ('owner','member')),
  status    text not null default 'accepted' check (status in ('pending','accepted')),
  joined_at timestamptz not null default now(),
  primary key (squad_id, user_id)
);
create index if not exists squad_members_user_idx on public.squad_members (user_id);

-- 2.4 cycle_tests ------------------------------------------------------------
create table if not exists public.cycle_tests (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 120),
  test_date     date not null,
  subjects      text[] not null check (cardinality(subjects) > 0),
  topic_ids     text[] not null default '{}',
  daily_minutes integer not null check (daily_minutes between 15 and 600),
  rest_dates    date[] not null default '{}',
  created_at    timestamptz not null default now()
);
create index if not exists cycle_tests_user_idx on public.cycle_tests (user_id, test_date);

-- 2.5 cycle_test_tasks -------------------------------------------------------
create table if not exists public.cycle_test_tasks (
  id             uuid primary key default gen_random_uuid(),
  cycle_test_id  uuid not null references public.cycle_tests (id) on delete cascade,
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  scheduled_date date not null,
  subject        text not null,
  topic_id       text,
  kind           text not null check (kind in ('learn','review','drill','sim','recap')),
  intensity      text not null check (intensity in ('warmup','drill','match')),
  minutes        integer not null check (minutes between 5 and 240),
  title          text not null,
  sort_order     integer not null default 0,
  completed      boolean not null default false,
  completed_at   timestamptz,
  created_at     timestamptz not null default now()
);
create index if not exists cycle_test_tasks_user_day_idx on public.cycle_test_tasks (user_id, scheduled_date);
create index if not exists cycle_test_tasks_test_idx on public.cycle_test_tasks (cycle_test_id);

-- 2.6 study_sessions ---------------------------------------------------------
create table if not exists public.study_sessions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject           text not null,   -- allowed codes: see 2.12
  topic_id          text,
  intensity         text not null check (intensity in ('warmup','drill','match')),
  planned_minutes   integer not null check (planned_minutes between 1 and 240),
  actual_minutes    integer not null check (actual_minutes between 0 and 600),
  started_at        timestamptz not null,
  ended_at          timestamptz not null,
  session_date      date not null,
  confidence        text check (confidence in ('red','amber','green')),
  paper_score       numeric(5,2) check (paper_score between 0 and 100),
  mark_loss_tags    text[] not null default '{}'
                    check (mark_loss_tags <@ array['forgot_formula','misread_command_word','calculation_slip','time_pressure']::text[]),
  debrief_completed boolean not null default false,
  xp_earned         integer not null default 0 check (xp_earned >= 0),
  task_id           uuid references public.cycle_test_tasks (id) on delete set null,
  source            text not null default 'timer' check (source in ('timer','manual')),
  focus_lock        boolean not null default false,  -- ran under Focus Lock to the end
  distraction_count smallint not null default 0 check (distraction_count between 0 and 999),
  created_at        timestamptz not null default now()
);
create index if not exists study_sessions_user_day_idx on public.study_sessions (user_id, session_date);
create index if not exists study_sessions_user_start_idx on public.study_sessions (user_id, started_at);  -- overlap check
create index if not exists study_sessions_task_idx on public.study_sessions (task_id);

-- Focus Lock (StudyFit 1.1): added in place for projects created before it existed.
alter table public.study_sessions add column if not exists focus_lock boolean not null default false;
alter table public.study_sessions add column if not exists distraction_count smallint not null default 0;
alter table public.study_sessions drop constraint if exists study_sessions_distraction_count_check;
alter table public.study_sessions add constraint study_sessions_distraction_count_check check (distraction_count between 0 and 999);

-- 2.7 topic_mastery ----------------------------------------------------------
create table if not exists public.topic_mastery (
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic_id         text not null,
  subject          text not null,   -- allowed codes: see 2.12
  rag              text not null default 'amber' check (rag in ('red','amber','green')),
  error_count      integer not null default 0 check (error_count >= 0),
  error_tags       jsonb not null default '{}'::jsonb,
  review_count     integer not null default 0 check (review_count >= 0),
  ease             numeric(4,2) not null default 2.30,
  interval_days    integer not null default 0,
  last_reviewed_at timestamptz,
  next_review_on   date,
  updated_at       timestamptz not null default now(),
  primary key (user_id, topic_id)
);

drop trigger if exists topic_mastery_updated_at on public.topic_mastery;
create trigger topic_mastery_updated_at
  before update on public.topic_mastery
  for each row execute function public.set_updated_at();

-- 2.8 exam_schedules ---------------------------------------------------------
create table if not exists public.exam_schedules (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject          text not null,   -- allowed codes: see 2.12
  paper_code       text not null check (char_length(paper_code) between 3 and 16),
  paper_name       text not null check (char_length(paper_name) between 1 and 80),
  exam_date        date not null,
  session          text not null check (session in ('AM','PM')),
  duration_minutes integer not null check (duration_minutes between 15 and 300),
  kind             text not null default 'official' check (kind in ('official','mock')),
  series           text check (series in ('feb_march','may_june','oct_nov')),
  notes            text,
  created_at       timestamptz not null default now()
);
create index if not exists exam_schedules_user_idx on public.exam_schedules (user_id, exam_date);

-- 2.9 wellness_logs ----------------------------------------------------------
create table if not exists public.wellness_logs (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  log_date          date not null,
  sleep_hours       numeric(3,1) check (sleep_hours between 0 and 14),
  stress            smallint check (stress between 1 and 5),
  hydration_glasses smallint not null default 0 check (hydration_glasses between 0 and 20),
  mood              text check (mood in ('energised','calm','okay','anxious','drained')),
  recovery_breaks   smallint not null default 0 check (recovery_breaks between 0 and 50),
  checked_in_at     timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, log_date)
);

drop trigger if exists wellness_logs_updated_at on public.wellness_logs;
create trigger wellness_logs_updated_at
  before update on public.wellness_logs
  for each row execute function public.set_updated_at();

-- 2.10 activity_feed ---------------------------------------------------------
create table if not exists public.activity_feed (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid(),
  kind       text not null check (kind in ('rings_closed','pr','streak','match_sim','cycle_test_ready','joined_squad')),
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint activity_feed_user_id_fkey foreign key (user_id) references public.profiles (id) on delete cascade
);
create index if not exists activity_feed_user_created_idx on public.activity_feed (user_id, created_at desc);

-- 2.11 activity_kudos --------------------------------------------------------
create table if not exists public.activity_kudos (
  activity_id uuid not null references public.activity_feed (id) on delete cascade,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (activity_id, user_id)
);
-- Full replica identity so DELETE events carry activity_id for live counters.
alter table public.activity_kudos replica identity full;
create index if not exists activity_kudos_user_idx on public.activity_kudos (user_id);

-- 2.12 Subject codes ---------------------------------------------------------
-- Kept in one place and re-applied on every run, so re-running this file on an
-- existing project picks up subject changes (Computer Science 0478 was removed;
-- Business Studies 0450, French 0520 and Spanish 0530 were added).
-- Must match SUBJECT_CODES in lib/syllabus.ts.
do $$
declare
  codes constant text := $c$array['0580','0607','0625','0620','0610','0417','0450','0500','0520','0530']::text[]$c$;
begin
  alter table public.profiles       drop constraint if exists profiles_subjects_check;
  alter table public.study_sessions drop constraint if exists study_sessions_subject_check;
  alter table public.topic_mastery  drop constraint if exists topic_mastery_subject_check;
  alter table public.exam_schedules drop constraint if exists exam_schedules_subject_check;

  execute format('alter table public.profiles add constraint profiles_subjects_check check (subjects <@ %s)', codes);
  execute format('alter table public.study_sessions add constraint study_sessions_subject_check check (subject = any (%s))', codes);
  execute format('alter table public.topic_mastery add constraint topic_mastery_subject_check check (subject = any (%s))', codes);
  execute format('alter table public.exam_schedules add constraint exam_schedules_subject_check check (subject = any (%s))', codes);
end
$$;

-- School support cards were removed from the app.
alter table public.profiles drop column if exists support_links;

-- ----------------------------------------------------------------------------
-- 3. Security-definer helpers (bypass RLS safely, no recursive policies)
-- ----------------------------------------------------------------------------

create or replace function public.is_squad_member(target_squad_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.squad_members sm
    where sm.squad_id = target_squad_id
      and sm.user_id = auth.uid()
      and sm.status = 'accepted'
  );
$$;

-- Wellness score (0–100). Mirrors lib/metrics.ts → wellnessScore().
--   sleep 50 · stress 20 · hydration 15 · recovery breaks 15
create or replace function public.wellness_score(
  p_sleep numeric, p_stress integer, p_glasses integer, p_breaks integer
)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select round(
      (case when p_sleep is null then 0
            else greatest(0, least(1, (p_sleep - 4) / 4.0)) * 50 end)
    + (case p_stress when 1 then 20 when 2 then 20 when 3 then 13 when 4 then 6 else 0 end)
    + least(1, coalesce(p_glasses, 0) / 6.0) * 15
    + least(1, coalesce(p_breaks, 0) / 2.0) * 15
  , 1);
$$;

-- Create a squad with a collision-free 6-character invite code.
create or replace function public.create_squad(p_name text)
returns public.squads
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code  text;
  v_squad public.squads;
  i       integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'Squad name must be at least 2 characters' using errcode = '22023';
  end if;

  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::integer, 1);
    end loop;
    exit when not exists (select 1 from public.squads s where s.invite_code = v_code);
  end loop;

  insert into public.squads (name, invite_code, created_by)
  values (left(btrim(p_name), 40), v_code, v_uid)
  returning * into v_squad;

  insert into public.squad_members (squad_id, user_id, role, status)
  values (v_squad.id, v_uid, 'owner', 'accepted');

  return v_squad;
end;
$$;

-- Join a squad by invite code (non-members cannot read squads directly).
create or replace function public.join_squad(p_code text)
returns public.squads
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_squad public.squads;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select * into v_squad
  from public.squads s
  where s.invite_code = upper(btrim(coalesce(p_code, '')));

  if not found then
    raise exception 'No squad found for that invite code' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.squad_members sm
    where sm.squad_id = v_squad.id and sm.user_id = v_uid and sm.status = 'accepted'
  ) then
    return v_squad;
  end if;

  select count(*) into v_count
  from public.squad_members sm
  where sm.squad_id = v_squad.id and sm.status = 'accepted';

  if v_count >= 30 then
    raise exception 'This squad is full (30 members max)' using errcode = '53400';
  end if;

  insert into public.squad_members (squad_id, user_id, role, status)
  values (v_squad.id, v_uid, 'member', 'accepted')
  on conflict (squad_id, user_id) do update set status = 'accepted';

  insert into public.activity_feed (user_id, kind, meta)
  values (v_uid, 'joined_squad', jsonb_build_object('squadName', v_squad.name));

  return v_squad;
end;
$$;

-- Leave a squad; deletes the squad when its last member leaves.
create or replace function public.leave_squad(p_squad_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  delete from public.squad_members sm
  where sm.squad_id = p_squad_id and sm.user_id = v_uid;

  if not exists (select 1 from public.squad_members sm where sm.squad_id = p_squad_id) then
    delete from public.squads s where s.id = p_squad_id;
  end if;
end;
$$;

-- Anti-burnout weekly leaderboard. Mirrors lib/metrics.ts:
--   day XP   = 1 × focus minutes + 25 × debriefs + 25 × unbroken Focus Lock sessions
--   × 1.5    when Focus, Syllabus and Wellness rings all close
--   cap 120  when the Wellness ring is under 50% (score < 40) or sleep < 6h
-- Returns aggregates only — squadmates never see each other's raw vitals.
create or replace function public.get_squad_leaderboard(p_squad_id uuid, p_week_start date, p_today date)
returns table(member_id uuid, display_name text, avatar_color text, weekly_xp integer, ring_closure_pct integer,
              streak_days integer, rings_closed_today integer, is_me boolean)
language sql stable security definer set search_path to ''
as $function$
  with members as (
    select p.id as uid, p.display_name as dname, p.avatar_color as color, p.daily_focus_goal as goal
    from public.squad_members sm
    join public.profiles p on p.id = sm.user_id
    where sm.squad_id = p_squad_id
      and sm.status = 'accepted'
      and public.is_squad_member(p_squad_id)
  ),
  calendar as (
    select m.uid, m.goal, (p_today - g.n) as day
    from members m
    cross join generate_series(0, 365) as g(n)
  ),
  sess as (
    select s.user_id as uid, s.session_date as day,
           sum(s.actual_minutes)::integer as minutes,
           (count(*) filter (where s.debrief_completed))::integer as debriefs,
           (count(*) filter (where s.focus_lock and s.distraction_count = 0))::integer as locks
    from public.study_sessions s
    where s.user_id in (select uid from members)
      and s.session_date between p_today - 365 and p_today
    group by s.user_id, s.session_date
  ),
  bonus as (
    select a.user_id as uid, a.attempt_date as day, sum(a.xp)::integer as xp
    from public.question_attempts a
    where a.user_id in (select uid from members)
      and a.attempt_date between p_week_start and p_today
    group by a.user_id, a.attempt_date
  ),
  well as (
    select w.user_id as uid, w.log_date as day, w.sleep_hours, w.stress,
           w.hydration_glasses, w.recovery_breaks
    from public.wellness_logs w
    where w.user_id in (select uid from members)
      and w.log_date between p_today - 365 and p_today
  ),
  daily as (
    select c.uid, c.day,
           coalesce(s.minutes, 0)  as minutes,
           coalesce(s.debriefs, 0) as debriefs,
           coalesce(s.locks, 0)    as locks,
           coalesce(b.xp, 0)       as bonus_xp,
           w.sleep_hours,
           case when w.sleep_hours < 6 or w.stress >= 4
                then greatest(15, (round(c.goal * 0.75 / 5.0) * 5)::integer)
                else c.goal end as focus_goal,
           greatest(2, least(4, round(c.goal / 30.0)::integer)) as syllabus_goal,
           public.wellness_score(w.sleep_hours, w.stress, w.hydration_glasses, w.recovery_breaks) as wscore
    from calendar c
    left join sess s on s.uid = c.uid and s.day = c.day
    left join bonus b on b.uid = c.uid and b.day = c.day
    left join well w on w.uid = c.uid and w.day = c.day
  ),
  closed as (
    select d.*,
           (d.minutes >= d.focus_goal)     as focus_closed,
           (d.debriefs >= d.syllabus_goal) as syllabus_closed,
           (d.wscore >= 80)                as wellness_closed
    from daily d
  ),
  scored as (
    select c.*,
           (c.focus_closed::integer + c.syllabus_closed::integer + c.wellness_closed::integer) as rings,
           (case
              when c.wscore < 40 or coalesce(c.sleep_hours, 24) < 6
                then least(120, round((c.minutes + 25 * c.debriefs + 25 * c.locks)
                     * (case when c.focus_closed and c.syllabus_closed and c.wellness_closed then 1.5 else 1.0 end)) + c.bonus_xp)
              else round((c.minutes + 25 * c.debriefs + 25 * c.locks)
                     * (case when c.focus_closed and c.syllabus_closed and c.wellness_closed then 1.5 else 1.0 end)) + c.bonus_xp
            end)::integer as day_xp
    from closed c
  ),
  weekly as (
    select sc.uid,
           sum(sc.day_xp)::integer as xp,
           round(100.0 * sum(sc.rings) / greatest(1, 3 * count(*)))::integer as ring_pct
    from scored sc
    where sc.day between p_week_start and p_today
    group by sc.uid
  ),
  anchors as (
    select sc.uid,
           case when bool_or(sc.focus_closed and sc.day = p_today) then p_today else p_today - 1 end as anchor
    from scored sc
    group by sc.uid
  ),
  streaks as (
    select a.uid,
           (a.anchor - coalesce(
              (select max(sc.day) from scored sc
                where sc.uid = a.uid and sc.day <= a.anchor and not sc.focus_closed),
              p_today - 366))::integer as streak
    from anchors a
  ),
  today as (
    select sc.uid, sc.rings from scored sc where sc.day = p_today
  )
  select m.uid,
         m.dname,
         m.color,
         coalesce(wk.xp, 0),
         coalesce(wk.ring_pct, 0),
         greatest(0, coalesce(st.streak, 0)),
         coalesce(t.rings, 0),
         (m.uid = auth.uid())
  from members m
  left join weekly  wk on wk.uid = m.uid
  left join streaks st on st.uid = m.uid
  left join today   t  on t.uid  = m.uid
  order by coalesce(wk.xp, 0) desc, m.dname asc;
$function$;

-- Private helpers (schema private is not exposed through the API).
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

-- log_study_session: the only way study sessions are written.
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

-- post_activity: squad feed posts the server can prove.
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

-- Trigger-only functions: nobody should call these through the API.
revoke all on function public.enforce_signup_policy() from public, anon, authenticated;
revoke all on function public.handle_new_user()       from public, anon, authenticated;

-- Lock down function execution to signed-in users.
revoke all on function public.is_squad_member(uuid)                    from public, anon;
revoke all on function public.create_squad(text)                       from public, anon;
revoke all on function public.join_squad(text)                         from public, anon;
revoke all on function public.leave_squad(uuid)                        from public, anon;
revoke all on function public.get_squad_leaderboard(uuid, date, date)  from public, anon;
grant execute on function public.is_squad_member(uuid)                   to authenticated;
grant execute on function public.create_squad(text)                      to authenticated;
grant execute on function public.join_squad(text)                        to authenticated;
grant execute on function public.leave_squad(uuid)                       to authenticated;
grant execute on function public.get_squad_leaderboard(uuid, date, date) to authenticated;
grant execute on function public.wellness_score(numeric, integer, integer, integer) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Row-Level Security
-- ----------------------------------------------------------------------------

alter table public.profiles         enable row level security;
alter table public.squads           enable row level security;
alter table public.squad_members    enable row level security;
alter table public.cycle_tests      enable row level security;
alter table public.cycle_test_tasks enable row level security;
alter table public.study_sessions   enable row level security;
alter table public.topic_mastery    enable row level security;
alter table public.exam_schedules   enable row level security;
alter table public.wellness_logs    enable row level security;
alter table public.activity_feed    enable row level security;
alter table public.activity_kudos   enable row level security;

grant select, insert, update, delete on
  public.profiles, public.squads, public.squad_members, public.cycle_tests,
  public.cycle_test_tasks, public.topic_mastery, public.exam_schedules,
  public.wellness_logs, public.activity_kudos
to authenticated;

-- Study sessions and squad feed posts are read/delete only. They are written
-- through log_study_session() and post_activity() (section 3), which validate
-- every value server-side, so minutes, XP and milestones can't be inflated.
grant select, delete on public.study_sessions, public.activity_feed to authenticated;
revoke insert, update on public.study_sessions from anon, authenticated;
revoke insert, update on public.activity_feed  from anon, authenticated;

-- Policies call (select auth.uid()) so Postgres evaluates it once per query,
-- not once per row.

-- 4.1 profiles: self + squadmates (read), self (write) -----------------------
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

-- 4.2 squads: members can read; writes go through RPCs ----------------------
drop policy if exists squads_select_members on public.squads;
create policy squads_select_members on public.squads
  for select to authenticated
  using (public.is_squad_member(id));

drop policy if exists squads_update_owner on public.squads;
create policy squads_update_owner on public.squads
  for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));

-- 4.3 squad_members: visible to fellow members; you can remove yourself ------
drop policy if exists squad_members_select on public.squad_members;
create policy squad_members_select on public.squad_members
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_squad_member(squad_id));

drop policy if exists squad_members_delete_self on public.squad_members;
create policy squad_members_delete_self on public.squad_members
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- 4.4 Strictly private tables: owner only -----------------------------------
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

-- study_sessions: the owner can read and delete; writes go through log_study_session().
drop policy if exists study_sessions_owner on public.study_sessions;

drop policy if exists study_sessions_select_own on public.study_sessions;
create policy study_sessions_select_own on public.study_sessions
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists study_sessions_delete_own on public.study_sessions;
create policy study_sessions_delete_own on public.study_sessions
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 4.5 activity_feed: self + squadmates (read), self (delete) -----------------
--     Posts are written only by post_activity() and join_squad().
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

drop policy if exists activity_feed_insert_self on public.activity_feed;

drop policy if exists activity_feed_delete_self on public.activity_feed;
create policy activity_feed_delete_self on public.activity_feed
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- 4.6 activity_kudos: visible when the activity is visible ------------------
drop policy if exists activity_kudos_select on public.activity_kudos;
create policy activity_kudos_select on public.activity_kudos
  for select to authenticated
  using (exists (select 1 from public.activity_feed a where a.id = activity_kudos.activity_id));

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

-- ----------------------------------------------------------------------------
-- 5. Realtime
-- ----------------------------------------------------------------------------

-- 5.1 Postgres Changes for the squad feed and kudos counters.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'activity_feed'
  ) then
    alter publication supabase_realtime add table public.activity_feed;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'activity_kudos'
  ) then
    alter publication supabase_realtime add table public.activity_kudos;
  end if;
end;
$$;

-- 5.2 Optional: authorise private Presence channels named 'squad:<uuid>'.
--     Used when NEXT_PUBLIC_SUPABASE_PRIVATE_REALTIME=true (see README).
do $$
begin
  if to_regclass('realtime.messages') is not null then
    -- Policies were named pulse_* before the StudyFit rename; drop either name.
    execute 'drop policy if exists pulse_squad_presence_read on realtime.messages';
    execute 'drop policy if exists studyfit_squad_presence_read on realtime.messages';
    execute $p$
      create policy studyfit_squad_presence_read on realtime.messages
        for select to authenticated
        using (
          case when realtime.topic() ~ '^squad:[0-9a-f-]{36}$'
               then public.is_squad_member(split_part(realtime.topic(), ':', 2)::uuid)
               else false end
        )
    $p$;
    execute 'drop policy if exists pulse_squad_presence_write on realtime.messages';
    execute 'drop policy if exists studyfit_squad_presence_write on realtime.messages';
    execute $p$
      create policy studyfit_squad_presence_write on realtime.messages
        for insert to authenticated
        with check (
          case when realtime.topic() ~ '^squad:[0-9a-f-]{36}$'
               then public.is_squad_member(split_part(realtime.topic(), ':', 2)::uuid)
               else false end
        )
    $p$;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Foundations (Phase 0B): admins, product metrics, account deletion,
--    scheduled jobs and keep-alive
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- 6.1 Admins (managed only from the Supabase SQL editor)
--      insert into private.admins (user_id)
--      select id from auth.users where email = 'you@podarinternationalschool.com';
-- ----------------------------------------------------------------------------
create table if not exists private.admins (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
revoke all on table private.admins from public, anon, authenticated;

create or replace function private.is_admin(p_uid uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_uid is not null and exists (select 1 from private.admins a where a.user_id = p_uid);
$$;
revoke all on function private.is_admin(uuid) from public, anon, authenticated;

-- Lets the app decide whether to show admin pages. Real checks happen server-side.
create or replace function public.am_i_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_admin(auth.uid());
$$;
revoke all on function public.am_i_admin() from public, anon;
grant execute on function public.am_i_admin() to authenticated;

-- ----------------------------------------------------------------------------
-- 6.2 Product metrics: first-party, pseudonymous (hashed user id), no content.
--    One row per student, event and day, so the table stays small.
-- ----------------------------------------------------------------------------
create table if not exists private.app_events (
  user_hash text    not null,
  event     text    not null,
  day       date    not null,
  hits      integer not null default 1 check (hits between 1 and 1000),
  primary key (user_hash, event, day)
);
revoke all on table private.app_events from public, anon, authenticated;

create or replace function public.track_event(p_event text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or p_event is null or p_event not in (
    'app_open', 'session_saved', 'checkin', 'squad_view',
    'question_set', 'flashcards', 'mock_paper', 'worksheet', 'quiz'
  ) then
    return;
  end if;
  insert into private.app_events (user_hash, event, day)
  values (
    encode(extensions.digest(v_uid::text || ':studyfit-metrics', 'sha256'), 'hex'),
    p_event,
    (now() at time zone private.user_timezone(v_uid))::date
  )
  on conflict (user_hash, event, day)
  do update set hits = least(private.app_events.hits + 1, 1000);
end;
$$;
revoke all on function public.track_event(text) from public, anon;
grant execute on function public.track_event(text) to authenticated;

-- Aggregates for /admin/metrics. Admins only; returns totals, never per-student data.
create or replace function public.admin_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today  date := (now() at time zone 'Asia/Kolkata')::date;
  v_result jsonb;
begin
  if not private.is_admin(auth.uid()) then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  with opens as (
    select e.user_hash, e.day from private.app_events e where e.event = 'app_open'
  ),
  firsts as (
    select o.user_hash, min(o.day) as first_day from opens o group by o.user_hash
  ),
  cohort as (
    select f.user_hash,
           exists (
             select 1 from opens o
             where o.user_hash = f.user_hash and o.day between f.first_day + 1 and f.first_day + 7
           ) as returned
    from firsts f
    where f.first_day between v_today - 37 and v_today - 7
  ),
  days as (
    select v_today - g.n as day from generate_series(0, 29) as g(n)
  )
  select jsonb_build_object(
    'generated_at',     now(),
    'accounts',         (select count(*) from auth.users),
    'onboarded',        (select count(*) from public.profiles p where p.onboarded),
    'squads',           (select count(*) from public.squads),
    'dau',              (select count(distinct o.user_hash) from opens o where o.day = v_today),
    'wau',              (select count(distinct o.user_hash) from opens o where o.day > v_today - 7),
    'mau',              (select count(distinct o.user_hash) from opens o where o.day > v_today - 30),
    'retention_7d',     (select case when count(*) = 0 then null
                                     else round(100.0 * count(*) filter (where c.returned) / count(*)) end
                         from cohort c),
    'retention_cohort', (select count(*) from cohort),
    'sessions_7d',      (select count(*) from public.study_sessions s where s.session_date > v_today - 7),
    'minutes_7d',       (select coalesce(sum(s.actual_minutes), 0) from public.study_sessions s where s.session_date > v_today - 7),
    'daily',            (select jsonb_agg(jsonb_build_object(
                                  'day', d.day,
                                  'active', (select count(distinct o.user_hash) from opens o where o.day = d.day)
                                ) order by d.day)
                         from days d),
    'features_7d',      (select coalesce(jsonb_object_agg(x.event, x.users), '{}'::jsonb)
                         from (select e.event, count(distinct e.user_hash) as users
                               from private.app_events e
                               where e.day > v_today - 7
                               group by e.event) x)
  ) into v_result;

  return v_result;
end;
$$;
revoke all on function public.admin_metrics() from public, anon;
grant execute on function public.admin_metrics() to authenticated;

-- ----------------------------------------------------------------------------
-- 6.3 Account deletion with a 7-day grace period
-- ----------------------------------------------------------------------------
create table if not exists private.account_deletions (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  requested_at timestamptz not null default now(),
  delete_after timestamptz not null default (now() + interval '7 days')
);
revoke all on table private.account_deletions from public, anon, authenticated;

create or replace function public.request_account_deletion()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_when timestamptz;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  insert into private.account_deletions (user_id) values (v_uid)
  on conflict (user_id) do nothing;
  select d.delete_after into v_when from private.account_deletions d where d.user_id = v_uid;
  return v_when;
end;
$$;

create or replace function public.cancel_account_deletion()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.account_deletions d where d.user_id = auth.uid();
$$;

create or replace function public.account_deletion_status()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select d.delete_after from private.account_deletions d where d.user_id = auth.uid();
$$;

revoke all on function public.request_account_deletion() from public, anon;
revoke all on function public.cancel_account_deletion()  from public, anon;
revoke all on function public.account_deletion_status()  from public, anon;
grant execute on function public.request_account_deletion() to authenticated;
grant execute on function public.cancel_account_deletion()  to authenticated;
grant execute on function public.account_deletion_status()  to authenticated;

-- Runs daily. Hands each squad a leaving student created to its longest-standing
-- member (or deletes it when nobody else is left), then deletes the account;
-- foreign keys cascade to every table holding that student's data.
create or replace function private.process_account_deletions()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_user  uuid;
  v_squad uuid;
  v_heir  uuid;
  v_count integer := 0;
begin
  for v_user in
    select d.user_id from private.account_deletions d where d.delete_after <= now()
  loop
    for v_squad in select s.id from public.squads s where s.created_by = v_user loop
      v_heir := null;
      select sm.user_id into v_heir
      from public.squad_members sm
      where sm.squad_id = v_squad and sm.user_id <> v_user and sm.status = 'accepted'
      order by sm.joined_at
      limit 1;
      if v_heir is null then
        delete from public.squads s where s.id = v_squad;
      else
        update public.squads s set created_by = v_heir where s.id = v_squad;
        update public.squad_members sm set role = 'owner' where sm.squad_id = v_squad and sm.user_id = v_heir;
      end if;
    end loop;
    delete from auth.users u where u.id = v_user;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.process_account_deletions() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6.4 Scheduled jobs (pg_cron)
-- ----------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('studyfit-account-deletions', '17 3 * * *',
  'select private.process_account_deletions()');
select cron.schedule('studyfit-metrics-retention', '23 4 1 * *',
  'delete from private.app_events where day < current_date - 400');

-- ----------------------------------------------------------------------------
-- 6.5 Keep-alive: a tiny real query, called every few days by a GitHub Action so
--    the free plan never pauses the project for inactivity.
-- ----------------------------------------------------------------------------
create or replace function public.keep_alive()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select coalesce((select max(d.created_at) from public.school_domains d), now());
$$;
revoke all on function public.keep_alive() from public;
grant execute on function public.keep_alive() to anon, authenticated;

-- ============================================================================
-- 7. Question bank (Phase 2): original Cambridge-style questions, server marking,
--    capped practice XP, reports, admin review and content sync.
-- ============================================================================

-- 7.1 Tables -------------------------------------------------------------------

create table if not exists public.question_bank (
  id            text primary key check (id ~ '^[0-9]{4}-[0-9A-Za-z._-]+$' and char_length(id) <= 64),
  subject       text not null check (subject in ('0580','0607','0625','0620','0610','0417','0450','0500','0520','0530')),
  topic_id      text not null check (char_length(topic_id) <= 32),
  subtopic      text check (char_length(subtopic) <= 120),
  tier          text not null default 'core' check (tier in ('core','extended')),
  type          text not null check (type in ('mcq','structured','calc','data','reading','writing')),
  marks         integer not null check (marks between 1 and 40),
  difficulty    integer not null default 2 check (difficulty between 1 and 5),
  command_words text[] not null default '{}',
  content       jsonb not null check (jsonb_typeof(content->'parts') = 'array' and jsonb_array_length(content->'parts') between 1 and 12),
  answer        jsonb not null default '{}'::jsonb,
  mark_scheme   jsonb not null default '{}'::jsonb,
  diagram       jsonb,
  template      jsonb,
  status        text not null default 'draft' check (status in ('draft','review','live','retired')),
  quality       jsonb not null default '{}'::jsonb,
  report_count  integer not null default 0,
  import_hash   text,
  reviewed_by   uuid references auth.users(id) on delete set null,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.question_attempts (
  id            uuid primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  question_id   text not null references public.question_bank(id) on delete cascade,
  seed          bigint not null default 1,
  set_id        text check (char_length(set_id) <= 64),
  response      jsonb not null default '[]'::jsonb,
  result        jsonb not null default '{}'::jsonb,
  marks_awarded integer not null,
  max_marks     integer not null,
  auto_marks    integer not null default 0,
  self_marks    integer not null default 0,
  self_marked   boolean not null default false,
  xp            integer not null default 0,
  time_ms       integer,
  attempt_date  date not null,
  created_at    timestamptz not null default now()
);

create table if not exists public.question_reports (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  question_id text not null references public.question_bank(id) on delete cascade,
  reason      text not null check (reason in ('wrong_answer','unclear','typo','diagram','other')),
  note        text check (char_length(note) <= 500),
  status      text not null default 'open' check (status in ('open','resolved','dismissed')),
  created_at  timestamptz not null default now()
);

-- English and languages (content arrives with those subjects' rollout).
create table if not exists public.passages (
  id         text primary key check (char_length(id) <= 64),
  subject    text not null check (subject in ('0580','0607','0625','0620','0610','0417','0450','0500','0520','0530')),
  genre      text not null,
  title      text not null,
  body       text not null,
  word_count integer not null default 0,
  level      integer not null default 2 check (level between 1 and 5),
  status     text not null default 'draft' check (status in ('draft','review','live','retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.writing_prompts (
  id           text primary key check (char_length(id) <= 64),
  subject      text not null check (subject in ('0580','0607','0625','0620','0610','0417','0450','0500','0520','0530')),
  task_type    text not null,
  prompt       text not null,
  word_min     integer,
  word_max     integer,
  time_minutes integer not null default 30,
  checklist    jsonb not null default '[]'::jsonb,
  model_answer text,
  status       text not null default 'draft' check (status in ('draft','review','live','retired')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- From the reference analysis: how many questions each topic gets, how mocks are weighted.
create table if not exists public.topic_weights (
  subject    text not null check (subject in ('0580','0607','0625','0620','0610','0417','0450','0500','0520','0530')),
  topic_id   text not null,
  weight     numeric not null default 1 check (weight >= 0),
  avg_marks  numeric,
  updated_at timestamptz not null default now(),
  primary key (subject, topic_id)
);

create index if not exists question_bank_topic_idx on public.question_bank (subject, topic_id, status);
create index if not exists question_bank_reviewed_by_idx on public.question_bank (reviewed_by);
create index if not exists question_attempts_user_day_idx on public.question_attempts (user_id, attempt_date);
create index if not exists question_attempts_question_idx on public.question_attempts (question_id);
create index if not exists question_reports_question_idx on public.question_reports (question_id, status);
create index if not exists question_reports_user_idx on public.question_reports (user_id, created_at);
create unique index if not exists question_reports_open_uniq on public.question_reports (user_id, question_id) where status = 'open';

-- 7.2 Row level security -------------------------------------------------------

alter table public.question_bank enable row level security;
alter table public.question_attempts enable row level security;
alter table public.question_reports enable row level security;
alter table public.passages enable row level security;
alter table public.writing_prompts enable row level security;
alter table public.topic_weights enable row level security;

create policy question_bank_read on public.question_bank for select to authenticated
  using (status = 'live' or (select public.am_i_admin()));
create policy question_bank_admin_update on public.question_bank for update to authenticated
  using ((select public.am_i_admin())) with check ((select public.am_i_admin()));

create policy question_attempts_select_own on public.question_attempts for select to authenticated
  using ((select auth.uid()) = user_id);

create policy question_reports_read on public.question_reports for select to authenticated
  using ((select auth.uid()) = user_id or (select public.am_i_admin()));
create policy question_reports_admin_update on public.question_reports for update to authenticated
  using ((select public.am_i_admin())) with check ((select public.am_i_admin()));

create policy passages_read on public.passages for select to authenticated
  using (status = 'live' or (select public.am_i_admin()));
create policy passages_admin_update on public.passages for update to authenticated
  using ((select public.am_i_admin())) with check ((select public.am_i_admin()));

create policy writing_prompts_read on public.writing_prompts for select to authenticated
  using (status = 'live' or (select public.am_i_admin()));
create policy writing_prompts_admin_update on public.writing_prompts for update to authenticated
  using ((select public.am_i_admin())) with check ((select public.am_i_admin()));

create policy topic_weights_read on public.topic_weights for select to authenticated using (true);

-- Writes go through the RPCs below (attempts, reports) or the import (content, weights).
revoke all on public.question_bank, public.question_attempts, public.question_reports,
              public.passages, public.writing_prompts, public.topic_weights from anon;
revoke insert, update, delete on public.question_bank, public.question_attempts, public.question_reports,
              public.passages, public.writing_prompts, public.topic_weights from authenticated;
grant select on public.question_bank, public.question_attempts, public.question_reports,
              public.passages, public.writing_prompts, public.topic_weights to authenticated;
grant update on public.question_bank, public.question_reports, public.passages, public.writing_prompts to authenticated;

-- 7.3 Admin edits: keep bookkeeping honest -------------------------------------

create or replace function private.question_bank_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  -- Direct API updates come from admins (RLS). They can't rewrite ids, counters or import state.
  if current_user = 'authenticated' then
    new.id := old.id;
    new.report_count := old.report_count;
    new.import_hash := old.import_hash;
    new.created_at := old.created_at;
    if new.status is distinct from old.status then
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    end if;
  end if;
  return new;
end $$;

create trigger question_bank_touch before update on public.question_bank
  for each row execute function private.question_bank_touch();

-- 7.4 Marking helpers (mirrored in lib/qbank: expr.ts, template.ts, numeric.ts) ---------

-- Evaluates a formula compiled to reverse Polish notation. Trig works in degrees.
create or replace function private.rpn_eval(p_tokens jsonb, p_vars jsonb)
returns double precision language plpgsql immutable set search_path = '' as $$
declare
  stack double precision[] := '{}';
  tok jsonb;
  t text;
  a double precision;
  b double precision;
  n integer;
begin
  if jsonb_typeof(p_tokens) is distinct from 'array' then
    raise exception 'rpn: not an array';
  end if;
  for tok in select value from jsonb_array_elements(p_tokens) loop
    n := coalesce(array_length(stack, 1), 0);
    if jsonb_typeof(tok) = 'number' then
      stack := stack || (tok::text)::double precision;
      continue;
    end if;
    t := tok #>> '{}';
    if t in ('+', '-', '*', '/', '^') then
      if n < 2 then raise exception 'rpn: stack underflow'; end if;
      b := stack[n];
      a := stack[n - 1];
      stack := stack[1:n - 2];
      stack := stack || case t
        when '+' then a + b
        when '-' then a - b
        when '*' then a * b
        when '/' then a / b
        else power(a, b) end;
    elsif t in ('neg', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log10', 'ln', 'abs') then
      if n < 1 then raise exception 'rpn: stack underflow'; end if;
      a := stack[n];
      stack := stack[1:n - 1];
      stack := stack || case t
        when 'neg' then -a
        when 'sqrt' then sqrt(a)
        when 'sin' then sin(radians(a))
        when 'cos' then cos(radians(a))
        when 'tan' then tan(radians(a))
        when 'asin' then degrees(asin(a))
        when 'acos' then degrees(acos(a))
        when 'atan' then degrees(atan(a))
        when 'log10' then log(a)
        when 'ln' then ln(a)
        else abs(a) end;
    elsif t = 'pi' then
      stack := stack || pi();
    elsif p_vars ? t then
      stack := stack || (p_vars ->> t)::double precision;
    else
      raise exception 'rpn: unknown token %', t;
    end if;
  end loop;
  if coalesce(array_length(stack, 1), 0) <> 1 then
    raise exception 'rpn: malformed expression';
  end if;
  return stack[1];
end $$;

-- Seeded values for a calculation template (Park-Miller generator, exact decimals).
create or replace function private.template_values(p_template jsonb, p_seed bigint)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  x bigint;
  v jsonb;
  d jsonb;
  k bigint;
  vals jsonb := '{}'::jsonb;
begin
  if p_template is null or jsonb_typeof(p_template -> 'vars') is distinct from 'array' then
    return vals;
  end if;
  x := ((coalesce(p_seed, 1) % 2147483646) + 2147483646) % 2147483646 + 1;
  for v in select value from jsonb_array_elements(p_template -> 'vars') loop
    x := (16807 * x) % 2147483647;
    k := round(((v ->> 'max')::numeric - (v ->> 'min')::numeric) / (v ->> 'step')::numeric);
    vals := vals || jsonb_build_object(v ->> 'name', (v ->> 'min')::numeric + (v ->> 'step')::numeric * (x % (k + 1)));
  end loop;
  for d in select value from jsonb_array_elements(coalesce(p_template -> 'derived', '[]'::jsonb)) loop
    vals := vals || jsonb_build_object(d ->> 'name', private.rpn_eval(d -> 'rpn', vals));
  end loop;
  return vals;
end $$;

-- A typed number is right if it is within 0.5% (or the part's tolerance), or if the
-- exact answer rounds to it at the precision the student wrote (2+ significant figures).
create or replace function private.numeric_correct(p_raw text, p_expected double precision,
  p_rel double precision default null, p_abs double precision default null)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  s text;
  m text[];
  ip text;
  frac text;
  e integer;
  v double precision;
  sig integer;
  place double precision;
  diff double precision;
begin
  if p_raw is null or p_expected is null or p_expected = 'NaN'::double precision
     or p_expected in ('Infinity'::double precision, '-Infinity'::double precision) then
    return false;
  end if;
  s := regexp_replace(trim(p_raw), '\s+', '', 'g');
  s := regexp_replace(s, '[x×]10\^?', 'e', 'i');
  s := replace(s, ',', '');
  m := regexp_match(s, '^([+-]?)([0-9]*)(?:\.([0-9]*))?(?:[eE]([+-]?[0-9]{1,3}))?$');
  if m is null or (coalesce(m[2], '') = '' and coalesce(m[3], '') = '') then
    return false;
  end if;
  ip := coalesce(m[2], '');
  frac := coalesce(m[3], '');
  e := coalesce(m[4], '0')::integer;
  if abs(e) > 300 or char_length(ip) + char_length(frac) > 30 then
    return false;
  end if;
  v := (m[1] || case when ip = '' then '0' else ip end || '.' || case when frac = '' then '0' else frac end || 'e' || e)::double precision;
  sig := char_length(ltrim(ip || frac, '0'));
  place := power(10::double precision, e - char_length(frac));
  diff := abs(v - p_expected);
  if diff <= greatest(coalesce(p_abs, 0), coalesce(p_rel, 0.005) * abs(p_expected)) + 1e-12 then
    return true;
  end if;
  return sig >= 2 and diff <= place / 2 + 1e-12 * greatest(1, abs(p_expected));
end $$;

revoke all on function private.rpn_eval(jsonb, jsonb) from public;
revoke all on function private.template_values(jsonb, bigint) from public;
revoke all on function private.numeric_correct(text, double precision, double precision, double precision) from public;
revoke all on function private.question_bank_touch() from public;

-- 7.5 Attempts: the server marks and pays XP -----------------------------------
-- XP: 1 per auto-marked mark, 0.5 per self-marked mark, at most 40 a day (lib/xp.ts).

create or replace function public.submit_question_attempt(
  p_id uuid,
  p_question_id text,
  p_seed bigint,
  p_responses jsonb,
  p_time_ms integer default null,
  p_set_id text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  q public.question_bank%rowtype;
  v_prev public.question_attempts%rowtype;
  v_vals jsonb;
  v_parts jsonb := '[]'::jsonb;
  v_part jsonb;
  v_ans jsonb;
  v_resp jsonb;
  v_kind text;
  v_marks integer;
  v_awarded integer;
  v_claim integer;
  v_correct boolean;
  v_expected double precision;
  v_auto integer := 0;
  v_self integer := 0;
  v_max integer := 0;
  v_day date;
  v_today_xp integer;
  v_count integer;
  v_xp integer;
  v_result jsonb;
  i integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_id is null or p_question_id is null then
    raise exception 'bad_request: missing id' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_responses, '[]'::jsonb)) <> 'array' then
    raise exception 'bad_request: responses must be an array' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('question_attempt:' || v_uid::text));

  select * into v_prev from public.question_attempts where id = p_id;
  if found then
    if v_prev.user_id <> v_uid then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    return v_prev.result; -- retries are idempotent
  end if;

  select * into q from public.question_bank where id = p_question_id and status = 'live';
  if not found then
    raise exception 'not_verified: question unavailable' using errcode = 'P0001';
  end if;

  v_day := (now() at time zone private.user_timezone(v_uid))::date;
  select count(*), coalesce(sum(xp), 0) into v_count, v_today_xp
    from public.question_attempts where user_id = v_uid and attempt_date = v_day;
  if v_count >= 400 then
    raise exception 'limit: daily question limit reached' using errcode = 'P0001';
  end if;

  v_vals := private.template_values(q.template, p_seed);

  for i in 0 .. jsonb_array_length(q.content -> 'parts') - 1 loop
    v_part := q.content -> 'parts' -> i;
    v_ans := coalesce(q.answer -> 'parts' -> i, '{}'::jsonb);
    v_resp := coalesce(p_responses -> i, '{}'::jsonb);
    v_kind := v_part ->> 'kind';
    v_marks := greatest(0, coalesce((v_part ->> 'marks')::integer, 0));
    v_claim := case when (v_resp ->> 'selfMarks') ~ '^[0-9]{1,2}$' then (v_resp ->> 'selfMarks')::integer else 0 end;
    v_max := v_max + v_marks;
    v_correct := null;
    v_expected := null;
    v_awarded := 0;

    if v_kind = 'mcq' then
      v_correct := coalesce((v_resp ->> 'choice') ~ '^[0-9]$' and (v_resp ->> 'choice')::integer = (v_ans ->> 'key')::integer, false);
      if v_correct then
        v_awarded := v_marks;
        v_auto := v_auto + v_marks;
      end if;
    elsif v_kind = 'numeric' then
      v_expected := case jsonb_typeof(v_ans -> 'answer')
        when 'number' then (v_ans ->> 'answer')::double precision
        else (v_vals ->> (v_ans ->> 'answer'))::double precision end;
      v_correct := private.numeric_correct(left(v_resp ->> 'value', 40), v_expected,
        (v_ans -> 'tolerance' ->> 'rel')::double precision, (v_ans -> 'tolerance' ->> 'abs')::double precision);
      if v_correct then
        v_awarded := v_marks;
        v_auto := v_auto + v_marks;
      else
        -- A wrong final answer can still earn method marks the student ticks.
        v_awarded := least(v_claim, greatest(v_marks - 1, 0));
        v_self := v_self + v_awarded;
      end if;
    else
      v_awarded := least(v_claim, v_marks);
      v_self := v_self + v_awarded;
    end if;

    v_parts := v_parts || jsonb_build_array(jsonb_build_object(
      'awarded', v_awarded, 'max', v_marks, 'correct', v_correct, 'expected', v_expected));
  end loop;

  v_xp := greatest(0, least(floor(v_auto + v_self * 0.5)::integer, 40 - v_today_xp));
  v_result := jsonb_build_object(
    'id', p_id,
    'marksAwarded', v_auto + v_self,
    'maxMarks', v_max,
    'autoMarks', v_auto,
    'selfMarks', v_self,
    'xp', v_xp,
    'date', v_day,
    'parts', v_parts);

  insert into public.question_attempts (id, user_id, question_id, seed, set_id, response, result,
    marks_awarded, max_marks, auto_marks, self_marks, self_marked, xp, time_ms, attempt_date)
  values (p_id, v_uid, q.id, coalesce(p_seed, 1), left(p_set_id, 64), coalesce(p_responses, '[]'::jsonb), v_result,
    v_auto + v_self, v_max, v_auto, v_self, v_self > 0, v_xp,
    case when p_time_ms is null then null else least(greatest(p_time_ms, 0), 3600000) end, v_day);

  return v_result;
end $$;

-- 7.6 Reports: three open reports pull a question back to review ---------------

create or replace function public.report_question(p_question_id text, p_reason text, p_note text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_open integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_reason is null or p_reason not in ('wrong_answer','unclear','typo','diagram','other') then
    raise exception 'bad_request: reason' using errcode = '22023';
  end if;
  if not exists (select 1 from public.question_bank where id = p_question_id and status = 'live') then
    raise exception 'not_verified: question unavailable' using errcode = 'P0001';
  end if;
  if (select count(*) from public.question_reports where user_id = v_uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'limit: too many reports today' using errcode = 'P0001';
  end if;

  insert into public.question_reports (user_id, question_id, reason, note)
  values (v_uid, p_question_id, p_reason, nullif(left(trim(coalesce(p_note, '')), 500), ''))
  on conflict (user_id, question_id) where status = 'open' do nothing;

  select count(*) into v_open from public.question_reports where question_id = p_question_id and status = 'open';
  update public.question_bank
     set report_count = v_open,
         status = case when v_open >= 3 and status = 'live' then 'review' else status end
   where id = p_question_id;
  return v_open;
end $$;

-- 7.7 Practice XP per day (Progress, weekly XP). Later phases add flashcards and quiz here.

create or replace function public.get_bonus_xp(p_since date)
returns table(day date, xp integer)
language sql stable set search_path = '' as $$
  select a.attempt_date, sum(a.xp)::integer
  from public.question_attempts a
  where a.user_id = (select auth.uid()) and a.attempt_date >= p_since
  group by a.attempt_date
  order by 1
$$;

revoke all on function public.submit_question_attempt(uuid, text, bigint, jsonb, integer, text) from public, anon;
revoke all on function public.report_question(text, text, text) from public, anon;
revoke all on function public.get_bonus_xp(date) from public, anon;
grant execute on function public.submit_question_attempt(uuid, text, bigint, jsonb, integer, text) to authenticated;
grant execute on function public.report_question(text, text, text) to authenticated;
grant execute on function public.get_bonus_xp(date) to authenticated;

-- 7.8 Admin content sync
create or replace function public.admin_import_questions(p_rows jsonb, p_weights jsonb default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  r jsonb;
  w record;
  v_hash text;
  v_existing text;
  v_found boolean;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_unchanged integer := 0;
begin
  if v_uid is null or not private.is_admin(v_uid) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'bad_request: rows must be an array of at most 2000 questions' using errcode = '22023';
  end if;

  for r in select value from jsonb_array_elements(p_rows) loop
    v_hash := r ->> 'import_hash';
    select import_hash, true into v_existing, v_found from public.question_bank where id = r ->> 'id';
    if not coalesce(v_found, false) then
      insert into public.question_bank (id, subject, topic_id, subtopic, tier, type, marks, difficulty, command_words,
        content, answer, mark_scheme, diagram, template, status, quality, import_hash)
      values (r ->> 'id', r ->> 'subject', r ->> 'topic_id', r ->> 'subtopic', r ->> 'tier', r ->> 'type',
        (r ->> 'marks')::integer, (r ->> 'difficulty')::integer,
        coalesce((select array_agg(value) from jsonb_array_elements_text(coalesce(r -> 'command_words', '[]'::jsonb))), '{}'),
        r -> 'content', coalesce(r -> 'answer', '{}'::jsonb), coalesce(r -> 'mark_scheme', '{}'::jsonb),
        nullif(r -> 'diagram', 'null'::jsonb), nullif(r -> 'template', 'null'::jsonb),
        'draft', coalesce(r -> 'quality', '{}'::jsonb), v_hash);
      v_inserted := v_inserted + 1;
    elsif v_existing is distinct from v_hash then
      update public.question_bank set
        subject = r ->> 'subject', topic_id = r ->> 'topic_id', subtopic = r ->> 'subtopic', tier = r ->> 'tier', type = r ->> 'type',
        marks = (r ->> 'marks')::integer, difficulty = (r ->> 'difficulty')::integer,
        command_words = coalesce((select array_agg(value) from jsonb_array_elements_text(coalesce(r -> 'command_words', '[]'::jsonb))), '{}'),
        content = r -> 'content', answer = coalesce(r -> 'answer', '{}'::jsonb), mark_scheme = coalesce(r -> 'mark_scheme', '{}'::jsonb),
        diagram = nullif(r -> 'diagram', 'null'::jsonb), template = nullif(r -> 'template', 'null'::jsonb),
        quality = coalesce(r -> 'quality', '{}'::jsonb), import_hash = v_hash,
        status = case when status = 'live' then 'review' else status end
      where id = r ->> 'id';
      v_updated := v_updated + 1;
    else
      v_unchanged := v_unchanged + 1;
    end if;
    v_found := false;
    v_existing := null;
  end loop;

  if jsonb_typeof(p_weights) = 'array' then
    for w in select * from jsonb_to_recordset(p_weights) as x(subject text, topic_id text, weight numeric) loop
      insert into public.topic_weights (subject, topic_id, weight) values (w.subject, w.topic_id, greatest(0, coalesce(w.weight, 1)))
      on conflict (subject, topic_id) do update set weight = excluded.weight, updated_at = now();
    end loop;
  end if;

  return jsonb_build_object('inserted', v_inserted, 'updated', v_updated, 'unchanged', v_unchanged);
end $$;

revoke all on function public.admin_import_questions(jsonb, jsonb) from public, anon;
grant execute on function public.admin_import_questions(jsonb, jsonb) to authenticated;

-- ============================================================================
--  Phase 2B · interface state on the profile (migration 20261202063803)
--  The spotlight tour and one-stop feature spotlights follow the student across
--  devices. No study data; written only by the owner (profiles_update_self).
-- ============================================================================
alter table public.profiles add column if not exists ui_state jsonb not null default '{}'::jsonb;

alter table public.profiles drop constraint if exists profiles_ui_state_shape;
alter table public.profiles add constraint profiles_ui_state_shape
  check (jsonb_typeof(ui_state) = 'object' and pg_column_size(ui_state) <= 2048);

comment on column public.profiles.ui_state is
  'Interface state: {"tourSeenAt": ISO time, "spotlights": [ids]}. Phase 2B.';

-- ============================================================================
--  Done. Next: Authentication → URL Configuration → add
--  http://localhost:3000/auth/callback (and your production URL) as redirect
--  URLs, then copy the project URL + anon key into .env.local.
-- ============================================================================

-- ════ 20261208000100_finish_app.sql ════
-- StudyFit: finish the app. Flashcards, notifications, live squad quiz, and one bonus-XP ledger
-- that the leaderboard reads. The server keeps score: every XP award happens in a SECURITY
-- DEFINER function with a daily cap (lib/xp.ts mirrors the numbers).

-- ── 0. Bonus XP ledger (flashcards, quiz) ────────────────────────────────────
create table if not exists public.bonus_xp_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null,
  source  text not null check (source in ('flashcards','quiz')),
  count   integer not null default 0 check (count >= 0),
  xp      integer not null default 0 check (xp >= 0),
  primary key (user_id, day, source)
);
alter table public.bonus_xp_days enable row level security;
drop policy if exists "bonus xp: read own" on public.bonus_xp_days;
create policy "bonus xp: read own" on public.bonus_xp_days for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.bonus_xp_days from authenticated, anon;

create or replace function private.local_today(p_uid uuid)
returns date language sql stable set search_path = '' as $$
  select (now() at time zone coalesce((select p.timezone from public.profiles p where p.id = p_uid), 'Asia/Kolkata'))::date;
$$;
revoke all on function private.local_today(uuid) from public, anon, authenticated;

-- ── 1. Flashcards ────────────────────────────────────────────────────────────
create table if not exists public.flashcard_decks (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject    text not null check (subject in ('0580','0607','0625','0620','0610','0417','0450','0500','0520','0530')),
  title      text not null check (char_length(title) between 1 and 80),
  visibility text not null default 'private' check (visibility in ('private','squad')),
  squad_id   uuid references public.squads (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint flashcard_decks_squad_needs_id check (visibility = 'private' or squad_id is not null)
);
create index if not exists flashcard_decks_owner_idx on public.flashcard_decks (owner_id);
create index if not exists flashcard_decks_squad_idx on public.flashcard_decks (squad_id);

create table if not exists public.flashcards (
  id         uuid primary key default gen_random_uuid(),
  deck_id    uuid not null references public.flashcard_decks (id) on delete cascade,
  front      text not null check (char_length(front) between 1 and 500),
  back       text not null check (char_length(back) between 1 and 1000),
  key_terms  text[] not null default '{}' check (cardinality(key_terms) <= 12),
  position   integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists flashcards_deck_idx on public.flashcards (deck_id);

alter table public.flashcard_decks enable row level security;
alter table public.flashcards enable row level security;

drop policy if exists "decks: read own or shared with my squad" on public.flashcard_decks;
create policy "decks: read own or shared with my squad" on public.flashcard_decks for select to authenticated
  using (owner_id = (select auth.uid()) or (visibility = 'squad' and squad_id is not null and public.is_squad_member(squad_id)));
drop policy if exists "decks: create own" on public.flashcard_decks;
create policy "decks: create own" on public.flashcard_decks for insert to authenticated
  with check (owner_id = (select auth.uid()) and (squad_id is null or public.is_squad_member(squad_id)));
drop policy if exists "decks: update own" on public.flashcard_decks;
create policy "decks: update own" on public.flashcard_decks for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and (squad_id is null or public.is_squad_member(squad_id)));
drop policy if exists "decks: delete own" on public.flashcard_decks;
create policy "decks: delete own" on public.flashcard_decks for delete to authenticated using (owner_id = (select auth.uid()));

drop policy if exists "cards: read with deck" on public.flashcards;
create policy "cards: read with deck" on public.flashcards for select to authenticated
  using (exists (select 1 from public.flashcard_decks d where d.id = deck_id
    and (d.owner_id = (select auth.uid()) or (d.visibility = 'squad' and d.squad_id is not null and public.is_squad_member(d.squad_id)))));
drop policy if exists "cards: write own decks" on public.flashcards;
create policy "cards: write own decks" on public.flashcards for all to authenticated
  using (exists (select 1 from public.flashcard_decks d where d.id = deck_id and d.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.flashcard_decks d where d.id = deck_id and d.owner_id = (select auth.uid())));

-- Review state per card. card_key is "starter:<deck>:<n>" for built-in decks or the card's uuid.
create table if not exists public.flashcard_reviews (
  user_id       uuid not null references auth.users (id) on delete cascade,
  card_key      text not null check (char_length(card_key) between 1 and 120),
  ease          numeric(4,2) not null default 2.50,
  interval_days integer not null default 0 check (interval_days between 0 and 3650),
  reps          integer not null default 0,
  lapses        integer not null default 0,
  due_on        date not null,
  last_grade    smallint check (last_grade between 1 and 4),
  reviewed_at   timestamptz not null default now(),
  primary key (user_id, card_key)
);
alter table public.flashcard_reviews enable row level security;
drop policy if exists "reviews: read own" on public.flashcard_reviews;
create policy "reviews: read own" on public.flashcard_reviews for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.flashcard_reviews from authenticated, anon;

-- SM-2 style scheduling + XP (1 XP per 5 reviews, 20 XP a day), all decided here.
create or replace function public.review_flashcard(p_card_key text, p_grade integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_today date;
  r public.flashcard_reviews%rowtype;
  v_found boolean;
  v_interval integer;
  v_ease numeric;
  v_count integer;
  v_xp_before integer;
  v_xp_after integer;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_grade is null or p_grade not between 1 and 4 then raise exception 'bad_request: grade 1-4' using errcode = '22023'; end if;
  if p_card_key is null or char_length(p_card_key) not between 1 and 120 then raise exception 'bad_request: card' using errcode = '22023'; end if;
  v_today := private.local_today(v_uid);

  select * into r from public.flashcard_reviews where user_id = v_uid and card_key = p_card_key for update;
  v_found := found;
  if not v_found then
    r.ease := 2.50; r.interval_days := 0; r.reps := 0; r.lapses := 0;
  end if;
  v_ease := r.ease;
  if p_grade = 1 then          -- Again
    v_interval := 0; r.reps := 0; r.lapses := r.lapses + 1; v_ease := greatest(1.30, v_ease - 0.20);
  elsif p_grade = 2 then       -- Hard
    v_interval := greatest(1, round(greatest(r.interval_days, 1) * 1.2)::integer); v_ease := greatest(1.30, v_ease - 0.15); r.reps := r.reps + 1;
  elsif p_grade = 3 then       -- Good
    v_interval := case when r.reps = 0 then 1 when r.reps = 1 then 3 else greatest(r.interval_days + 1, round(r.interval_days * v_ease)::integer) end;
    r.reps := r.reps + 1;
  else                         -- Easy
    v_interval := case when r.reps = 0 then 3 when r.reps = 1 then 5 else greatest(r.interval_days + 2, round(r.interval_days * v_ease * 1.3)::integer) end;
    v_ease := least(3.00, v_ease + 0.15); r.reps := r.reps + 1;
  end if;
  v_interval := least(v_interval, 365);

  insert into public.flashcard_reviews (user_id, card_key, ease, interval_days, reps, lapses, due_on, last_grade, reviewed_at)
  values (v_uid, p_card_key, v_ease, v_interval, r.reps, r.lapses, v_today + v_interval, p_grade, now())
  on conflict (user_id, card_key) do update set ease = excluded.ease, interval_days = excluded.interval_days, reps = excluded.reps,
    lapses = excluded.lapses, due_on = excluded.due_on, last_grade = excluded.last_grade, reviewed_at = excluded.reviewed_at;

  insert into public.bonus_xp_days (user_id, day, source, count, xp) values (v_uid, v_today, 'flashcards', 1, 0)
  on conflict (user_id, day, source) do update set count = public.bonus_xp_days.count + 1
  returning count, xp into v_count, v_xp_before;
  v_xp_after := least(20, v_count / 5);
  if v_xp_after > v_xp_before then
    update public.bonus_xp_days set xp = v_xp_after where user_id = v_uid and day = v_today and source = 'flashcards';
  else
    v_xp_after := v_xp_before;
  end if;

  return jsonb_build_object('interval_days', v_interval, 'due_on', v_today + v_interval, 'ease', v_ease,
    'xp_awarded', v_xp_after - v_xp_before, 'xp_today', v_xp_after, 'reviews_today', v_count);
end $$;
revoke all on function public.review_flashcard(text, integer) from public, anon;
grant execute on function public.review_flashcard(text, integer) to authenticated;

-- Match mode personal bests per deck (owner-only).
create table if not exists public.flashcard_bests (
  user_id   uuid not null references auth.users (id) on delete cascade,
  deck_key  text not null check (char_length(deck_key) between 1 and 120),
  best_ms   integer not null check (best_ms between 1000 and 3600000),
  set_at    timestamptz not null default now(),
  primary key (user_id, deck_key)
);
alter table public.flashcard_bests enable row level security;
drop policy if exists "bests: own" on public.flashcard_bests;
create policy "bests: own" on public.flashcard_bests for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ── 2. Notifications ─────────────────────────────────────────────────────────
alter table public.profiles add column if not exists notification_prefs jsonb not null default
  '{"streak":true,"review":true,"countdown":true,"social":true,"push":false,"email":false,"quietStart":"22:30","quietEnd":"07:00"}'::jsonb;

create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  type       text not null check (type in ('streak','review','countdown','social','kudos','system')),
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null default '' check (char_length(body) <= 300),
  link       text check (link is null or (link ~ '^/' and link !~ '^//' and link !~ '^/\\')),
  dedupe_key text,
  read_at    timestamptz,
  pushed_at  timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "notifications: read own" on public.notifications;
create policy "notifications: read own" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "notifications: mark own read" on public.notifications;
create policy "notifications: mark own read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "notifications: delete own" on public.notifications;
create policy "notifications: delete own" on public.notifications for delete to authenticated using (user_id = (select auth.uid()));
revoke insert, update on public.notifications from authenticated, anon;
grant update (read_at) on public.notifications to authenticated;

create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint   text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists "push: own" on public.push_subscriptions;
create policy "push: own" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- One place that creates notifications: respects each person's per-type toggles, dedupes.
create or replace function private.notify(p_user uuid, p_type text, p_title text, p_body text, p_link text, p_dedupe text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_prefs jsonb;
  v_pref_key text := case when p_type = 'kudos' then 'social' else p_type end;
begin
  select notification_prefs into v_prefs from public.profiles where id = p_user;
  if v_prefs is null then return; end if;
  if p_type <> 'system' and coalesce((v_prefs ->> v_pref_key)::boolean, true) = false then return; end if;
  insert into public.notifications (user_id, type, title, body, link, dedupe_key)
  values (p_user, p_type, left(p_title, 120), left(coalesce(p_body, ''), 300), p_link, p_dedupe)
  on conflict (user_id, dedupe_key) do nothing;
end $$;
revoke all on function private.notify(uuid, text, text, text, text, text) from public, anon, authenticated;

-- Social: squadmates hear about rings closed, PRs and streaks; kudos reach the person.
create or replace function private.on_activity_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_mate uuid;
  v_title text;
begin
  if new.kind not in ('rings_closed','pr','streak') then return new; end if;
  select display_name into v_name from public.profiles where id = new.user_id;
  v_title := case new.kind
    when 'rings_closed' then coalesce(v_name, 'A squadmate') || ' closed all three rings'
    when 'pr' then coalesce(v_name, 'A squadmate') || ' set a new personal best'
    else coalesce(v_name, 'A squadmate') || ' is on a ' || coalesce(new.meta ->> 'days', 'new') || '-day streak' end;
  for v_mate in
    select distinct m2.user_id from public.squad_members m1
    join public.squad_members m2 on m2.squad_id = m1.squad_id and m2.status = 'accepted'
    where m1.user_id = new.user_id and m1.status = 'accepted' and m2.user_id <> new.user_id
  loop
    perform private.notify(v_mate, 'social', v_title, 'Send kudos from Squads.', '/squads', 'activity:' || new.id::text);
  end loop;
  return new;
end $$;
drop trigger if exists activity_notify on public.activity_feed;
create trigger activity_notify after insert on public.activity_feed for each row execute function private.on_activity_notify();

create or replace function private.on_kudos_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
  v_name text;
begin
  select user_id into v_owner from public.activity_feed where id = new.activity_id;
  if v_owner is null or v_owner = new.user_id then return new; end if;
  select display_name into v_name from public.profiles where id = new.user_id;
  perform private.notify(v_owner, 'kudos', coalesce(v_name, 'A squadmate') || ' sent you kudos', '', '/squads',
    'kudos:' || new.activity_id::text || ':' || new.user_id::text);
  return new;
end $$;
drop trigger if exists kudos_notify on public.activity_kudos;
create trigger kudos_notify after insert on public.activity_kudos for each row execute function private.on_kudos_notify();

-- Scheduler (pg_cron, every 15 minutes): streak rescue, review nudge, countdown check-ins.
-- Works in each person's own timezone and never inside their quiet hours.
create or replace function private.run_notification_scheduler()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  p record;
  v_local timestamp;
  v_today date;
  v_time time;
  v_quiet_start time;
  v_quiet_end time;
  v_quiet boolean;
  v_minutes integer;
  v_due integer;
  e record;
  v_days integer;
  v_sent integer := 0;
begin
  for p in select id, timezone, daily_focus_goal, notification_prefs from public.profiles loop
    begin
      v_local := now() at time zone coalesce(p.timezone, 'Asia/Kolkata');
    exception when others then
      v_local := now() at time zone 'Asia/Kolkata';
    end;
    v_today := v_local::date;
    v_time := v_local::time;
    v_quiet_start := coalesce(nullif(p.notification_prefs ->> 'quietStart', '')::time, '22:30');
    v_quiet_end := coalesce(nullif(p.notification_prefs ->> 'quietEnd', '')::time, '07:00');
    v_quiet := case when v_quiet_start > v_quiet_end then v_time >= v_quiet_start or v_time < v_quiet_end
                    else v_time >= v_quiet_start and v_time < v_quiet_end end;
    continue when v_quiet;

    -- Streak rescue from 20:30: streak of 2+ days and today's Focus ring still open.
    if v_time >= '20:30' then
      select coalesce(sum(actual_minutes), 0) into v_minutes from public.study_sessions where user_id = p.id and session_date = v_today;
      if v_minutes < p.daily_focus_goal
         and (select coalesce(sum(actual_minutes), 0) from public.study_sessions where user_id = p.id and session_date = v_today - 1) >= p.daily_focus_goal
         and (select coalesce(sum(actual_minutes), 0) from public.study_sessions where user_id = p.id and session_date = v_today - 2) >= p.daily_focus_goal then
        perform private.notify(p.id, 'streak', 'Keep your streak alive', (p.daily_focus_goal - v_minutes) || ' focus minutes left to close today''s ring.', '/training', 'streak:' || v_today);
        v_sent := v_sent + 1;
      end if;
    end if;

    -- Review nudge from 16:00: topics or flashcards due.
    if v_time >= '16:00' then
      select (select count(*) from public.topic_mastery where user_id = p.id and next_review_on <= v_today)
           + (select count(*) from public.flashcard_reviews where user_id = p.id and due_on <= v_today) into v_due;
      if v_due > 0 then
        perform private.notify(p.id, 'review', 'Reviews are due', v_due || case when v_due = 1 then ' item is' else ' items are' end || ' ready for a quick Warm-Up.', '/training?mode=warmup', 'review:' || v_today);
        v_sent := v_sent + 1;
      end if;
    end if;

    -- Countdown check-ins: 14 days, 7 days and 48 hours before a paper or cycle test.
    for e in
      select 'exam:' || id::text as key, paper_name as name, exam_date as on_date from public.exam_schedules where user_id = p.id and exam_date between v_today and v_today + 14
      union all
      select 'cycle:' || id::text, name, test_date from public.cycle_tests where user_id = p.id and test_date between v_today and v_today + 14
    loop
      v_days := e.on_date - v_today;
      if v_days in (14, 7, 2) then
        perform private.notify(p.id, 'countdown',
          case when v_days = 2 then e.name || ' is in 48 hours' else e.name || ' is in ' || v_days || ' days' end,
          case when v_days = 2 then 'Keep it light: Warm-Ups and sleep.' else 'Check your plan is on track.' end,
          '/plan', 'countdown:' || e.key || ':' || v_days);
        v_sent := v_sent + 1;
      end if;
    end loop;
  end loop;
  return v_sent;
end $$;
revoke all on function private.run_notification_scheduler() from public, anon, authenticated;

-- ── 3. Live squad quiz ───────────────────────────────────────────────────────
create table if not exists public.quiz_rooms (
  id                  uuid primary key default gen_random_uuid(),
  squad_id            uuid not null references public.squads (id) on delete cascade,
  host_id             uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  code                text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  title               text not null check (char_length(title) between 1 and 80),
  subject             text,
  status              text not null default 'lobby' check (status in ('lobby','live','done')),
  questions           jsonb not null,           -- [{prompt, options[4]}]: no answers here
  current_index       integer not null default -1,
  question_started_at timestamptz,
  created_at          timestamptz not null default now(),
  finished_at         timestamptz
);
create index if not exists quiz_rooms_squad_idx on public.quiz_rooms (squad_id);
create index if not exists quiz_rooms_host_idx on public.quiz_rooms (host_id);

create table if not exists private.quiz_keys (
  room_id uuid primary key references public.quiz_rooms (id) on delete cascade,
  answers smallint[] not null
);

create table if not exists public.quiz_players (
  room_id   uuid not null references public.quiz_rooms (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  score     integer not null default 0,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index if not exists quiz_players_user_idx on public.quiz_players (user_id);

create table if not exists public.quiz_answers (
  room_id     uuid not null references public.quiz_rooms (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  q_index     smallint not null,
  choice      smallint not null,
  correct     boolean not null,
  points      integer not null default 0,
  answered_at timestamptz not null default now(),
  primary key (room_id, user_id, q_index)
);
create index if not exists quiz_answers_user_idx on public.quiz_answers (user_id);

alter table public.quiz_rooms enable row level security;
alter table public.quiz_players enable row level security;
alter table public.quiz_answers enable row level security;
drop policy if exists "quiz rooms: squad reads" on public.quiz_rooms;
create policy "quiz rooms: squad reads" on public.quiz_rooms for select to authenticated using (public.is_squad_member(squad_id));
drop policy if exists "quiz players: squad reads" on public.quiz_players;
create policy "quiz players: squad reads" on public.quiz_players for select to authenticated
  using (exists (select 1 from public.quiz_rooms r where r.id = room_id and public.is_squad_member(r.squad_id)));
drop policy if exists "quiz answers: read own" on public.quiz_answers;
create policy "quiz answers: read own" on public.quiz_answers for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.quiz_rooms, public.quiz_players, public.quiz_answers from authenticated, anon;

create or replace function public.create_quiz_room(p_squad_id uuid, p_title text, p_subject text, p_questions jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_room uuid;
  v_code text;
  q jsonb;
  v_public jsonb := '[]'::jsonb;
  v_answers smallint[] := '{}';
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_squad_member(p_squad_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) not between 3 and 15 then
    raise exception 'bad_request: 3-15 questions' using errcode = '22023';
  end if;
  for q in select value from jsonb_array_elements(p_questions) loop
    if jsonb_typeof(q -> 'options') <> 'array' or jsonb_array_length(q -> 'options') not between 2 and 4
       or (q ->> 'answer')::integer not between 0 and jsonb_array_length(q -> 'options') - 1
       or char_length(coalesce(q ->> 'prompt', '')) not between 1 and 300 then
      raise exception 'bad_request: question shape' using errcode = '22023';
    end if;
    v_public := v_public || jsonb_build_array(jsonb_build_object('prompt', q ->> 'prompt', 'options', q -> 'options'));
    v_answers := v_answers || ((q ->> 'answer')::smallint);
  end loop;
  -- One open room per host.
  update public.quiz_rooms set status = 'done', finished_at = now() where host_id = v_uid and status <> 'done';
  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when v_code ~ '^[A-Z0-9]{6}$' and not exists (select 1 from public.quiz_rooms where code = v_code);
  end loop;
  insert into public.quiz_rooms (squad_id, host_id, code, title, subject, questions)
  values (p_squad_id, v_uid, v_code, left(coalesce(nullif(trim(p_title), ''), 'Squad quiz'), 80), p_subject, v_public)
  returning id into v_room;
  insert into private.quiz_keys (room_id, answers) values (v_room, v_answers);
  insert into public.quiz_players (room_id, user_id) values (v_room, v_uid);
  return jsonb_build_object('room_id', v_room, 'code', v_code);
end $$;

create or replace function public.join_quiz_room(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  r public.quiz_rooms%rowtype;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into r from public.quiz_rooms where code = upper(trim(p_code));
  if not found or r.status = 'done' then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.is_squad_member(r.squad_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.quiz_players (room_id, user_id) values (r.id, v_uid) on conflict do nothing;
  return r.id;
end $$;

create or replace function public.advance_quiz_room(p_room uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  r public.quiz_rooms%rowtype;
  v_total integer;
  v_players integer;
  pl record;
  v_today date;
  v_prev integer;
  v_gain integer;
begin
  select * into r from public.quiz_rooms where id = p_room for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if r.host_id <> v_uid then raise exception 'forbidden: host only' using errcode = '42501'; end if;
  if r.status = 'done' then return jsonb_build_object('status', 'done'); end if;
  v_total := jsonb_array_length(r.questions);
  if r.current_index + 1 < v_total then
    update public.quiz_rooms set status = 'live', current_index = r.current_index + 1, question_started_at = now() where id = p_room;
    return jsonb_build_object('status', 'live', 'index', r.current_index + 1);
  end if;
  update public.quiz_rooms set status = 'done', finished_at = now() where id = p_room;
  -- Leaderboard XP: rooms with 2+ players; 1 XP per 50 points, 60 a day. The host wrote the
  -- answers, so the host plays for fun.
  select count(*) into v_players from public.quiz_players where room_id = p_room;
  if v_players >= 2 then
    for pl in select user_id, score from public.quiz_players where room_id = p_room and user_id <> r.host_id loop
      v_today := private.local_today(pl.user_id);
      select coalesce(xp, 0) into v_prev from public.bonus_xp_days where user_id = pl.user_id and day = v_today and source = 'quiz';
      v_gain := greatest(0, least(60 - coalesce(v_prev, 0), pl.score / 50));
      insert into public.bonus_xp_days (user_id, day, source, count, xp) values (pl.user_id, v_today, 'quiz', 1, v_gain)
      on conflict (user_id, day, source) do update set count = public.bonus_xp_days.count + 1, xp = public.bonus_xp_days.xp + v_gain;
    end loop;
  end if;
  return jsonb_build_object('status', 'done');
end $$;

create or replace function public.submit_quiz_answer(p_room uuid, p_index integer, p_choice integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  r public.quiz_rooms%rowtype;
  v_answer smallint;
  v_elapsed numeric;
  v_correct boolean;
  v_points integer := 0;
begin
  select * into r from public.quiz_rooms where id = p_room;
  if not found or r.status <> 'live' or r.current_index <> p_index then raise exception 'closed' using errcode = '22023'; end if;
  if not exists (select 1 from public.quiz_players where room_id = p_room and user_id = v_uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  v_elapsed := extract(epoch from now() - r.question_started_at);
  if v_elapsed > 16 then raise exception 'closed: time' using errcode = '22023'; end if;
  select answers[p_index + 1] into v_answer from private.quiz_keys where room_id = p_room;
  v_correct := (p_choice = v_answer);
  if v_correct then v_points := round(1000 * (1 - least(v_elapsed, 15) / 30.0))::integer; end if;
  insert into public.quiz_answers (room_id, user_id, q_index, choice, correct, points) values (p_room, v_uid, p_index, p_choice, v_correct, v_points)
  on conflict do nothing;
  if found then update public.quiz_players set score = score + v_points where room_id = p_room and user_id = v_uid; end if;
  return jsonb_build_object('correct', v_correct, 'points', v_points);
end $$;

-- The right answer is revealed once the question is over (time up, moved on, or room done).
create or replace function public.quiz_reveal(p_room uuid, p_index integer)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare
  r public.quiz_rooms%rowtype;
begin
  select * into r from public.quiz_rooms where id = p_room;
  if not found or not public.is_squad_member(r.squad_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if r.status = 'done' or p_index < r.current_index or (p_index = r.current_index and now() > r.question_started_at + interval '15 seconds') then
    return (select answers[p_index + 1] from private.quiz_keys where room_id = p_room);
  end if;
  return null;
end $$;

revoke all on function public.create_quiz_room(uuid, text, text, jsonb), public.join_quiz_room(text), public.advance_quiz_room(uuid),
  public.submit_quiz_answer(uuid, integer, integer), public.quiz_reveal(uuid, integer) from public, anon;
grant execute on function public.create_quiz_room(uuid, text, text, jsonb), public.join_quiz_room(text), public.advance_quiz_room(uuid),
  public.submit_quiz_answer(uuid, integer, integer), public.quiz_reveal(uuid, integer) to authenticated;

-- Realtime: notifications, quiz rooms and scores stream to clients (RLS still applies).
do $$
begin
  begin alter publication supabase_realtime add table public.notifications; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.quiz_rooms; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.quiz_players; exception when duplicate_object then null; end;
end $$;

-- ── 4. Leaderboard counts flashcard and quiz XP too ──────────────────────────
do $$
declare
  d text := pg_get_functiondef('public.get_squad_leaderboard(uuid,date,date)'::regprocedure);
  old_cte text := E'    select a.user_id as uid, a.attempt_date as day, sum(a.xp)::integer as xp\n    from public.question_attempts a\n    where a.user_id in (select uid from members)\n      and a.attempt_date between p_week_start and p_today\n    group by a.user_id, a.attempt_date\n';
  new_cte text := E'    select x.uid, x.day, sum(x.xp)::integer as xp from (\n      select a.user_id as uid, a.attempt_date as day, a.xp from public.question_attempts a\n      where a.user_id in (select uid from members) and a.attempt_date between p_week_start and p_today\n      union all\n      select b.user_id, b.day, b.xp from public.bonus_xp_days b\n      where b.user_id in (select uid from members) and b.day between p_week_start and p_today\n    ) x group by x.uid, x.day\n';
begin
  if position('bonus_xp_days' in d) > 0 then return; end if;
  if position(old_cte in d) = 0 then raise exception 'leaderboard bonus CTE not found'; end if;
  execute replace(d, old_cte, new_cte);
end $$;

-- ════ 20261208000150_notification_scheduler_cron.sql ════
create extension if not exists pg_cron;
select cron.schedule('studyfit-notifications', '*/15 * * * *', 'select private.run_notification_scheduler()');

-- ════ 20261208000200_bonus_xp_all_sources.sql ════
-- Your own daily XP (Today, Progress) counts flashcard and quiz XP too, like the leaderboard.
create or replace function public.get_bonus_xp(p_since date)
returns table(day date, xp integer)
language sql stable set search_path = '' as $$
  select x.day, sum(x.xp)::integer
  from (
    select a.attempt_date as day, a.xp from public.question_attempts a
    where a.user_id = (select auth.uid()) and a.attempt_date >= p_since
    union all
    select b.day, b.xp from public.bonus_xp_days b
    where b.user_id = (select auth.uid()) and b.day >= p_since
  ) x
  group by x.day
  order by 1
$$;

-- ============================================================================
-- Phase 8 (migration 20261208090000_phase8_social_revision): multiple squads,
-- friends, topic summaries. Redefines create_squad/join_squad/leave_squad and
-- the activity_feed select policy above with their final versions.
-- ============================================================================
-- ============================================================================
-- Phase 8: multiple squads (8D), friends (8E), topic summaries (8F)
--
-- 8D  A student can be in up to 5 squads (enforced in create_squad/join_squad),
--     and picks one as their primary (profiles.primary_squad_id, validated by
--     trigger so it is always a squad they belong to).
-- 8E  Friends are added by personal invite code (link or QR), never by search.
--     friendships rows are readable only by their two participants and written
--     only through RPCs. Friends see each other's streak and whether they've
--     trained today, plus milestone posts for kudos, never PR scores, grades,
--     weak topics or mark-loss tags (Ground Rule 9).
-- 8F  topic_summaries: written-in-advance revision notes per syllabus topic,
--     draft until an admin publishes them (same discipline as the question bank).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 8D. Multiple squads
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists primary_squad_id uuid references public.squads (id) on delete set null;

create index if not exists profiles_primary_squad_idx on public.profiles (primary_squad_id);

-- The primary squad must be one the student actually belongs to.
create or replace function private.check_primary_squad()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.primary_squad_id is not null
     and new.primary_squad_id is distinct from old.primary_squad_id
     and not exists (
       select 1 from public.squad_members sm
       where sm.squad_id = new.primary_squad_id
         and sm.user_id = new.id
         and sm.status = 'accepted'
     ) then
    raise exception 'You can only pick a squad you are in' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.check_primary_squad() from public, anon, authenticated;

drop trigger if exists profiles_primary_squad_check on public.profiles;
create trigger profiles_primary_squad_check
  before update of primary_squad_id on public.profiles
  for each row execute function private.check_primary_squad();

create or replace function public.set_primary_squad(p_squad_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_squad_id is not null and not public.is_squad_member(p_squad_id) then
    raise exception 'You can only pick a squad you are in' using errcode = '42501';
  end if;
  update public.profiles set primary_squad_id = p_squad_id where id = v_uid;
end;
$$;

-- Create a squad (now capped at 5 squads per student).
create or replace function public.create_squad(p_name text)
returns public.squads
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code  text;
  v_squad public.squads;
  i       integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'Squad name must be at least 2 characters' using errcode = '22023';
  end if;
  if (select count(*) from public.squad_members sm where sm.user_id = v_uid and sm.status = 'accepted') >= 5 then
    raise exception 'You''re already in 5 squads. Leave one to start another.' using errcode = '53400';
  end if;

  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::integer, 1);
    end loop;
    exit when not exists (select 1 from public.squads s where s.invite_code = v_code);
  end loop;

  insert into public.squads (name, invite_code, created_by)
  values (left(btrim(p_name), 40), v_code, v_uid)
  returning * into v_squad;

  insert into public.squad_members (squad_id, user_id, role, status)
  values (v_squad.id, v_uid, 'owner', 'accepted');

  -- First squad becomes the primary one.
  update public.profiles set primary_squad_id = v_squad.id
  where id = v_uid and primary_squad_id is null;

  return v_squad;
end;
$$;

-- Join a squad by invite code (capped at 5 squads per student, 30 members per squad).
create or replace function public.join_squad(p_code text)
returns public.squads
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_squad public.squads;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select * into v_squad
  from public.squads s
  where s.invite_code = upper(btrim(coalesce(p_code, '')));

  if not found then
    raise exception 'No squad found for that invite code' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.squad_members sm
    where sm.squad_id = v_squad.id and sm.user_id = v_uid and sm.status = 'accepted'
  ) then
    return v_squad;
  end if;

  if (select count(*) from public.squad_members sm where sm.user_id = v_uid and sm.status = 'accepted') >= 5 then
    raise exception 'You''re already in 5 squads. Leave one to join another.' using errcode = '53400';
  end if;

  select count(*) into v_count
  from public.squad_members sm
  where sm.squad_id = v_squad.id and sm.status = 'accepted';

  if v_count >= 30 then
    raise exception 'This squad is full (30 members max)' using errcode = '53400';
  end if;

  insert into public.squad_members (squad_id, user_id, role, status)
  values (v_squad.id, v_uid, 'member', 'accepted')
  on conflict (squad_id, user_id) do update set status = 'accepted';

  update public.profiles set primary_squad_id = v_squad.id
  where id = v_uid and primary_squad_id is null;

  insert into public.activity_feed (user_id, kind, meta)
  values (v_uid, 'joined_squad', jsonb_build_object('squadName', v_squad.name));

  return v_squad;
end;
$$;

-- Leave a squad; deletes the squad when its last member leaves. If it was the
-- primary squad, another squad (the oldest remaining) becomes primary.
create or replace function public.leave_squad(p_squad_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  delete from public.squad_members sm
  where sm.squad_id = p_squad_id and sm.user_id = v_uid;

  update public.profiles p
  set primary_squad_id = (
    select sm.squad_id from public.squad_members sm
    join public.squads s on s.id = sm.squad_id
    where sm.user_id = v_uid and sm.status = 'accepted'
    order by s.created_at
    limit 1
  )
  where p.id = v_uid and p.primary_squad_id = p_squad_id;

  if not exists (select 1 from public.squad_members sm where sm.squad_id = p_squad_id) then
    delete from public.squads s where s.id = p_squad_id;
  end if;
end;
$$;

revoke all on function public.set_primary_squad(uuid) from public, anon;
grant execute on function public.set_primary_squad(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 8E. Friends
-- ---------------------------------------------------------------------------
-- Personal invite codes live outside public so they never show up in profile reads.
create table if not exists private.friend_codes (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  code       text not null unique check (code ~ '^[A-Z2-9]{6}$'),
  created_at timestamptz not null default now()
);
revoke all on table private.friend_codes from public, anon, authenticated;

create table if not exists public.friendships (
  id           uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users (id) on delete cascade,
  addressee_id uuid not null references auth.users (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending','accepted')),
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  constraint friendships_not_self check (requester_id <> addressee_id)
);
-- One row per pair, whichever way round it was sent.
create unique index if not exists friendships_pair_idx
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists friendships_requester_idx on public.friendships (requester_id, status);
create index if not exists friendships_addressee_idx on public.friendships (addressee_id, status);

alter table public.friendships enable row level security;
drop policy if exists "friendships: read own" on public.friendships;
create policy "friendships: read own" on public.friendships for select to authenticated
  using (requester_id = (select auth.uid()) or addressee_id = (select auth.uid()));
revoke all on public.friendships from anon;
revoke insert, update, delete on public.friendships from authenticated;
grant select on public.friendships to authenticated;

-- Your personal friend code (created the first time you ask for it).
create or replace function public.get_or_create_friend_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code  text;
  i       integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  select fc.code into v_code from private.friend_codes fc where fc.user_id = v_uid;
  if v_code is not null then
    return v_code;
  end if;
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::integer, 1);
    end loop;
    exit when not exists (select 1 from private.friend_codes fc where fc.code = v_code);
  end loop;
  insert into private.friend_codes (user_id, code) values (v_uid, v_code)
  on conflict (user_id) do nothing;
  select fc.code into v_code from private.friend_codes fc where fc.user_id = v_uid;
  return v_code;
end;
$$;

-- Send a request with someone's code. If they already asked you, it's accepted.
-- Returns the friendship's status: 'pending' or 'accepted'.
create or replace function public.send_friend_request(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_target uuid;
  v_row    public.friendships;
  v_count  integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select fc.user_id into v_target
  from private.friend_codes fc
  where fc.code = upper(btrim(coalesce(p_code, '')));

  if v_target is null then
    raise exception 'No one found for that friend code' using errcode = 'P0002';
  end if;
  if v_target = v_uid then
    raise exception 'That''s your own friend code' using errcode = '22023';
  end if;

  select * into v_row from public.friendships f
  where least(f.requester_id, f.addressee_id) = least(v_uid, v_target)
    and greatest(f.requester_id, f.addressee_id) = greatest(v_uid, v_target);

  if found then
    if v_row.status = 'pending' and v_row.addressee_id = v_uid then
      update public.friendships set status = 'accepted', responded_at = now()
      where id = v_row.id;
      return 'accepted';
    end if;
    return v_row.status;
  end if;

  select count(*) into v_count from public.friendships f
  where (f.requester_id = v_uid or f.addressee_id = v_uid);
  if v_count >= 100 then
    raise exception 'You''ve reached the friend limit (100)' using errcode = '53400';
  end if;

  insert into public.friendships (requester_id, addressee_id, status)
  values (v_uid, v_target, 'pending');
  return 'pending';
end;
$$;

-- Accept or decline a request someone sent you.
create or replace function public.respond_friend_request(p_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_accept then
    update public.friendships set status = 'accepted', responded_at = now()
    where id = p_id and addressee_id = v_uid and status = 'pending';
  else
    delete from public.friendships
    where id = p_id and addressee_id = v_uid and status = 'pending';
  end if;
end;
$$;

-- Remove a friend, or cancel a request you sent.
create or replace function public.remove_friend(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  delete from public.friendships
  where id = p_id and (requester_id = v_uid or addressee_id = v_uid);
end;
$$;

-- Friends and requests, with only what friends may see: name, colour, streak and
-- whether they've trained today (accepted friends only). No grades, topics or tags.
create or replace function public.get_friends()
returns table(friendship_id uuid, friend_id uuid, display_name text, avatar_color text,
              status text, incoming boolean, streak_days integer, active_today boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  return query
    select f.id,
           o.uid,
           p.display_name,
           p.avatar_color,
           f.status,
           (f.status = 'pending' and f.addressee_id = v_uid),
           case when f.status = 'accepted'
                then private.focus_streak(o.uid, (now() at time zone private.user_timezone(o.uid))::date)
                else 0 end,
           case when f.status = 'accepted'
                then exists (
                  select 1 from public.study_sessions s
                  where s.user_id = o.uid
                    and s.session_date = (now() at time zone private.user_timezone(o.uid))::date
                )
                else false end
    from public.friendships f
    cross join lateral (
      select case when f.requester_id = v_uid then f.addressee_id else f.requester_id end as uid
    ) o
    join public.profiles p on p.id = o.uid
    where f.requester_id = v_uid or f.addressee_id = v_uid
    order by f.status, p.display_name;
end;
$$;

revoke all on function public.get_or_create_friend_code()          from public, anon;
revoke all on function public.send_friend_request(text)            from public, anon;
revoke all on function public.respond_friend_request(uuid, boolean) from public, anon;
revoke all on function public.remove_friend(uuid)                  from public, anon;
revoke all on function public.get_friends()                        from public, anon;
grant execute on function public.get_or_create_friend_code()          to authenticated;
grant execute on function public.send_friend_request(text)            to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.remove_friend(uuid)                  to authenticated;
grant execute on function public.get_friends()                        to authenticated;

-- Friends can see each other's milestone posts (to send kudos), except PR posts,
-- which carry a paper score and stay self + squad only.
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
    or (
      activity_feed.kind <> 'pr'
      and exists (
        select 1 from public.friendships f
        where f.status = 'accepted'
          and (
            (f.requester_id = (select auth.uid()) and f.addressee_id = activity_feed.user_id)
            or (f.addressee_id = (select auth.uid()) and f.requester_id = activity_feed.user_id)
          )
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 8F. Topic summaries
-- ---------------------------------------------------------------------------
create table if not exists public.topic_summaries (
  id         text primary key check (char_length(id) between 3 and 80),
  subject    text not null check (subject in ('0580','0607','0625','0620','0610','0417','0450','0500','0520','0530')),
  topic_id   text not null,
  title      text not null check (char_length(title) between 1 and 120),
  content    jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object'),
  status     text not null default 'draft' check (status in ('draft','live')),
  updated_at timestamptz not null default now(),
  unique (subject, topic_id)
);
create index if not exists topic_summaries_subject_idx on public.topic_summaries (subject, status);

alter table public.topic_summaries enable row level security;
drop policy if exists "topic_summaries: read live" on public.topic_summaries;
create policy "topic_summaries: read live" on public.topic_summaries for select to authenticated
  using (status = 'live' or public.am_i_admin());
revoke all on public.topic_summaries from anon;
revoke insert, update, delete on public.topic_summaries from authenticated;
grant select on public.topic_summaries to authenticated;

-- Admins sync the summaries shipped in content/summaries: new → draft, changed live → draft (review).
create or replace function public.admin_import_topic_summaries(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_row  jsonb;
  v_n    integer := 0;
begin
  if v_uid is null or not private.is_admin(v_uid) then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Expected an array' using errcode = '22023';
  end if;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    insert into public.topic_summaries as ts (id, subject, topic_id, title, content, status)
    values (v_row ->> 'id', v_row ->> 'subject', v_row ->> 'topicId', v_row ->> 'title',
            coalesce(v_row -> 'content', '{}'::jsonb), 'draft')
    on conflict (id) do update
      set title      = excluded.title,
          content    = excluded.content,
          status     = case when ts.content is distinct from excluded.content
                              or ts.title is distinct from excluded.title
                            then 'draft' else ts.status end,
          updated_at = now();
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

create or replace function public.admin_set_topic_summary_status(p_id text, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not private.is_admin(v_uid) then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  if p_status not in ('draft','live') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;
  update public.topic_summaries set status = p_status, updated_at = now() where id = p_id;
end;
$$;

revoke all on function public.admin_import_topic_summaries(jsonb)       from public, anon;
revoke all on function public.admin_set_topic_summary_status(text, text) from public, anon;
grant execute on function public.admin_import_topic_summaries(jsonb)       to authenticated;
grant execute on function public.admin_set_topic_summary_status(text, text) to authenticated;
