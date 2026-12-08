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
