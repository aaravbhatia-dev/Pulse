-- Phase 2: StudyFit Question Bank (original, Cambridge-style questions).
-- Content is written as JSON in content/qbank, imported by scripts/qbank/import, checked,
-- reviewed by admins in /admin/questions, and only `live` questions reach students.
-- Marking and XP are computed here; lib/qbank mirrors the same rules for instant feedback.

-- 1. Tables -------------------------------------------------------------------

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

-- 2. Row level security -------------------------------------------------------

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

-- 3. Admin edits: keep bookkeeping honest -------------------------------------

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

-- 4. Marking helpers (mirrored in lib/qbank: expr.ts, template.ts, numeric.ts) ---------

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

-- 5. Attempts: the server marks and pays XP -----------------------------------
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

-- 6. Reports: three open reports pull a question back to review ---------------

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

-- 7. Practice XP per day (Progress, weekly XP). Later phases add flashcards and quiz here.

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

-- 8. Leaderboard: practice XP joins the daily total (after the balance multiplier,
--    inside the anti-burnout cap). Mirrors computeDayStats(..., bonusXp) in lib/metrics.ts.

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
