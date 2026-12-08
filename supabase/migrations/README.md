# Database migrations

`supabase/schema.sql` is the full, re-runnable schema and always describes the
**final** state of the database. The files here record each change applied to the
live project since the original setup, in order, with the version the database
recorded for it.

| Version | Migration | Status |
|---|---|---|
| 20261118192750 | school_lock_and_subject_update | Applied (folded into schema.sql) |
| 20261118192908 | lock_down_trigger_functions | Applied (folded into schema.sql) |
| 20261118213632 | studyfit_focus_lock | Applied (folded into schema.sql) |
| 20261118220833 | studyfit_rename_presence_policies | Applied (folded into schema.sql) |
| 20261130205405 | phase0_expand_verified_writes | Applied |
| 20261130211602 | phase0b_foundations | Applied |
| (pending) | phase0_lockdown | Apply after the Phase 0 app version is live |

## Phase 0 rollout (expand, then lock down)

1. `20261130205405_phase0_expand_verified_writes.sql` adds `log_study_session()`,
   `post_activity()`, the private helpers, profile time zones, indexes and the faster
   RLS policies. The previous app version keeps working because direct inserts are
   still allowed.
2. Deploy the app version that writes through those functions.
3. Apply `pending/phase0_lockdown.sql`. It revokes direct `INSERT`/`UPDATE` on
   `study_sessions` and `activity_feed`, so only the server-verified functions can
   write them. Then move the file here, prefixed with the version Supabase records.

Never edit an applied migration. Add a new one instead, and mirror the change into
`schema.sql`.

`supabase/tests/phase0_checks.sql` re-runs the Phase 0 checks against the live
database inside a transaction that always rolls back.

## Phase 2: question bank (applied)

| Version | Name | What it does |
|---|---|---|
| `20261130215122` | phase2_question_bank | `question_bank`, `question_attempts`, `question_reports`, `passages`, `writing_prompts`, `topic_weights` with RLS; server marking (`submit_question_attempt`, 40 XP/day cap), reports (3 open → review), `get_bonus_xp`, practice XP in `get_squad_leaderboard` |
| `20261130221235` | phase2_admin_import | `admin_import_questions`: admins sync the content shipped in `content/qbank` (new → draft, changed live → review) |

Content flow: write JSON in `content/qbank/<subject>/` → `npm test` (schema + automated checks) → deploy → Settings → Question review → **Import into the bank** → approve. `npm run qbank:import` writes the same upsert as SQL if you prefer the SQL editor.

## Phase 2B: Training (applied)

| Version | Name | What it does |
|---|---|---|
| `20261208000100` | finish_app | Flashcards (decks, cards, reviews with SM-2 + XP, match bests), notifications (inbox, push subscriptions, prefs, social triggers, scheduler), live squad quiz (rooms, private answer keys, players, answers, RPCs), `bonus_xp_days` ledger, leaderboard counts it |
| `20261208000150` | notification_scheduler_cron | `pg_cron` runs `private.run_notification_scheduler()` every 15 minutes |
| `20261208000200` | bonus_xp_all_sources | `get_bonus_xp` includes flashcard and quiz XP |
| `20261202063803` | phase2b_profile_ui_state | `profiles.ui_state` (jsonb object, at most 2 KB): the spotlight tour and feature spotlights are remembered per student, not per device |

Already applied to the live project. A fresh project needs it before the Phase 2B app runs, because the app writes `ui_state` when the tour ends (`schema.sql` includes it).

## Phase 8: social and revision (applied 8 Dec 2026)

| Version | Name | What it does |
|---|---|---|
| `20261208090000` | phase8_social_revision | Up to 5 squads per student (`create_squad`/`join_squad`), `profiles.primary_squad_id` + `set_primary_squad`; friends by personal code (`private.friend_codes`, `friendships`, `get_or_create_friend_code`, `send_friend_request`, `respond_friend_request`, `remove_friend`, `get_friends`); friends can read each other's non-PR feed posts for kudos; `topic_summaries` (draft/live) with `admin_import_topic_summaries` and `admin_set_topic_summary_status` |
