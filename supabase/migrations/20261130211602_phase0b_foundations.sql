-- ============================================================================
--  StudyFit Phase 0B: foundations
--  Admin list, first-party product metrics, account deletion with a 7-day
--  grace period (processed daily by pg_cron), and a keep-alive endpoint.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Admins (managed only from the Supabase SQL editor)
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
-- 2. Product metrics: first-party, pseudonymous (hashed user id), no content.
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
-- 3. Account deletion with a 7-day grace period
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
-- 4. Scheduled jobs (pg_cron)
-- ----------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('studyfit-account-deletions', '17 3 * * *',
  'select private.process_account_deletions()');
select cron.schedule('studyfit-metrics-retention', '23 4 1 * *',
  'delete from private.app_events where day < current_date - 400');

-- ----------------------------------------------------------------------------
-- 5. Keep-alive: a tiny real query, called every few days by a GitHub Action so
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
