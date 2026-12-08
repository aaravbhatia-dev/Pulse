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
