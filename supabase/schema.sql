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
-- ============================================================================

create extension if not exists pgcrypto;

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
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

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
create or replace function public.get_squad_leaderboard(
  p_squad_id uuid, p_week_start date, p_today date
)
returns table (
  member_id          uuid,
  display_name       text,
  avatar_color       text,
  weekly_xp          integer,
  ring_closure_pct   integer,
  streak_days        integer,
  rings_closed_today integer,
  is_me              boolean
)
language sql
stable
security definer
set search_path = ''
as $$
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
           w.sleep_hours,
           case when w.sleep_hours < 6 or w.stress >= 4
                then greatest(15, (round(c.goal * 0.75 / 5.0) * 5)::integer)
                else c.goal end as focus_goal,
           greatest(2, least(4, round(c.goal / 30.0)::integer)) as syllabus_goal,
           public.wellness_score(w.sleep_hours, w.stress, w.hydration_glasses, w.recovery_breaks) as wscore
    from calendar c
    left join sess s on s.uid = c.uid and s.day = c.day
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
                     * (case when c.focus_closed and c.syllabus_closed and c.wellness_closed then 1.5 else 1.0 end)))
              else round((c.minutes + 25 * c.debriefs + 25 * c.locks)
                     * (case when c.focus_closed and c.syllabus_closed and c.wellness_closed then 1.5 else 1.0 end))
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
$$;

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
  public.cycle_test_tasks, public.study_sessions, public.topic_mastery,
  public.exam_schedules, public.wellness_logs, public.activity_feed, public.activity_kudos
to authenticated;

-- 4.1 profiles: self + squadmates (read), self (write) -------------------------
drop policy if exists profiles_select_self_or_squadmates on public.profiles;
create policy profiles_select_self_or_squadmates on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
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
  with check (id = auth.uid());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- 4.2 squads: members can read; writes go through RPCs ----------------------
drop policy if exists squads_select_members on public.squads;
create policy squads_select_members on public.squads
  for select to authenticated
  using (public.is_squad_member(id));

drop policy if exists squads_update_owner on public.squads;
create policy squads_update_owner on public.squads
  for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

-- 4.3 squad_members: visible to fellow members; you can remove yourself ------
drop policy if exists squad_members_select on public.squad_members;
create policy squad_members_select on public.squad_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_squad_member(squad_id));

drop policy if exists squad_members_delete_self on public.squad_members;
create policy squad_members_delete_self on public.squad_members
  for delete to authenticated
  using (user_id = auth.uid());

-- 4.4 Strictly private tables: owner only -----------------------------------
drop policy if exists wellness_logs_owner on public.wellness_logs;
create policy wellness_logs_owner on public.wellness_logs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists topic_mastery_owner on public.topic_mastery;
create policy topic_mastery_owner on public.topic_mastery
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists cycle_tests_owner on public.cycle_tests;
create policy cycle_tests_owner on public.cycle_tests
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists cycle_test_tasks_owner on public.cycle_test_tasks;
create policy cycle_test_tasks_owner on public.cycle_test_tasks
  for all to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.cycle_tests ct
      where ct.id = cycle_test_id and ct.user_id = auth.uid()
    )
  );

drop policy if exists exam_schedules_owner on public.exam_schedules;
create policy exam_schedules_owner on public.exam_schedules
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists study_sessions_owner on public.study_sessions;
create policy study_sessions_owner on public.study_sessions
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4.5 activity_feed: self + squadmates (read), self (write) ------------------
drop policy if exists activity_feed_select on public.activity_feed;
create policy activity_feed_select on public.activity_feed
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.squad_members sm
      where sm.user_id = activity_feed.user_id
        and sm.status = 'accepted'
        and public.is_squad_member(sm.squad_id)
    )
  );

drop policy if exists activity_feed_insert_self on public.activity_feed;
create policy activity_feed_insert_self on public.activity_feed
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists activity_feed_delete_self on public.activity_feed;
create policy activity_feed_delete_self on public.activity_feed
  for delete to authenticated
  using (user_id = auth.uid());

-- 4.6 activity_kudos: visible when the activity is visible ------------------
drop policy if exists activity_kudos_select on public.activity_kudos;
create policy activity_kudos_select on public.activity_kudos
  for select to authenticated
  using (exists (select 1 from public.activity_feed a where a.id = activity_kudos.activity_id));

drop policy if exists activity_kudos_insert_self on public.activity_kudos;
create policy activity_kudos_insert_self on public.activity_kudos
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.activity_feed a where a.id = activity_id)
  );

drop policy if exists activity_kudos_delete_self on public.activity_kudos;
create policy activity_kudos_delete_self on public.activity_kudos
  for delete to authenticated
  using (user_id = auth.uid());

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

-- ============================================================================
--  Done. Next: Authentication → URL Configuration → add
--  http://localhost:3000/auth/callback (and your production URL) as redirect
--  URLs, then copy the project URL + anon key into .env.local.
-- ============================================================================
