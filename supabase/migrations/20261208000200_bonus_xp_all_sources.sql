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
