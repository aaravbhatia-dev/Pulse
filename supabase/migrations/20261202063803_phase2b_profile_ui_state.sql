-- Phase 2B: interface state that follows the student across devices (the spotlight tour,
-- one-stop feature spotlights). No study data. Written only by its owner (profiles_update_self).
alter table public.profiles add column if not exists ui_state jsonb not null default '{}'::jsonb;

alter table public.profiles drop constraint if exists profiles_ui_state_shape;
alter table public.profiles add constraint profiles_ui_state_shape
  check (jsonb_typeof(ui_state) = 'object' and pg_column_size(ui_state) <= 2048);

comment on column public.profiles.ui_state is
  'Interface state: {"tourSeenAt": ISO time, "spotlights": [ids]}. Phase 2B.';
