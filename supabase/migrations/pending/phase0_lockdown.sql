-- ============================================================================
--  StudyFit Phase 0 (part 2 of 2): lock-down
--  Apply ONLY after the app version that calls log_study_session() and
--  post_activity() is live. From here on, sessions and feed posts can only be
--  written through those server-verified functions.
-- ============================================================================

revoke insert, update on public.study_sessions from anon, authenticated;
revoke insert, update on public.activity_feed  from anon, authenticated;

drop policy if exists study_sessions_owner on public.study_sessions;

drop policy if exists study_sessions_select_own on public.study_sessions;
create policy study_sessions_select_own on public.study_sessions
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists study_sessions_delete_own on public.study_sessions;
create policy study_sessions_delete_own on public.study_sessions
  for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists activity_feed_insert_self on public.activity_feed;
