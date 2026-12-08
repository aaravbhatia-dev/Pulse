-- Phase 2: admins sync the question content that ships with the app (content/qbank) into the
-- bank from /admin/questions. Same rules as scripts/qbank/import: new questions arrive as drafts;
-- a question is rewritten only when its import_hash changed; a changed live question returns to review.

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
