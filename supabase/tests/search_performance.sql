-- Run only against a disposable/staging database after the migration.
-- Synthetic submissions are inserted within a transaction and rolled back.
begin;
do $test$
declare
  marker text := 'perf' || replace(gen_random_uuid()::text, '-', '');
  term text;
  expected text[];
  actual text[];
  idx text;
begin
  foreach idx in array array[
    'submissions_name_trgm_idx', 'submissions_student_id_trgm_idx',
    'submissions_email_trgm_idx', 'submissions_research_title_trgm_idx',
    'submissions_lower_name_trgm_idx', 'submissions_lower_student_id_trgm_idx',
    'submissions_status_date_id_idx', 'submissions_research_type_date_id_idx',
    'submissions_name_date_id_idx'
  ] loop
    if not exists (
      select 1 from pg_catalog.pg_index i
      join pg_catalog.pg_class c on c.oid = i.indexrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = idx
        and i.indrelid = 'public.submissions'::regclass and i.indisvalid
    ) then raise exception 'Missing valid performance index: %', idx; end if;
  end loop;

  if has_function_privilege('anon', 'public.search_clearance_submissions(text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.search_clearance_submissions(text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.search_clearance_submissions(text)', 'EXECUTE') then
    raise exception 'Coordinator search RPC privileges changed';
  end if;

  insert into public.submissions (id, name, email, student_id, level, course,
    graduation_month, graduation_year, research_type, submitted_at)
  values
    (marker || '1', marker || ' Alpha%_X' || chr(92) || 'Tail', 'perf@example.invalid', marker || 'A', 'grad', 'Test', 'March', '2026', 'Thesis', now()),
    (marker || '2', marker || ' AlphaABXtail', 'perf@example.invalid', marker || 'B', 'grad', 'Test', 'March', '2026', 'Thesis', now()),
    (marker || '3', marker || ' beta*', 'perf@example.invalid', marker || '%_ID', 'grad', 'Test', 'March', '2026', 'Thesis', now());

  foreach term in array array[
    upper(marker), marker || ' alpha%', marker || ' alpha%_',
    marker || ' alpha%_X' || chr(92), marker || ' beta*',
    marker || '%_ID', marker || ' no-match'
  ] loop
    select coalesce(array_agg(q.id order by q.submitted_at desc, q.id desc), array[]::text[]) into expected
    from (select s.id, s.submitted_at from public.submissions s
      where strpos(lower(s.name), lower(term)) > 0 or strpos(lower(s.student_id), lower(term)) > 0
      order by s.submitted_at desc, s.id desc limit 25) q;
    select coalesce(array_agg(q.id order by q.submitted_at desc, q.id desc), array[]::text[]) into actual
    from public.search_clearance_submissions(term) q;
    if expected is distinct from actual then
      raise exception 'Coordinator literal search regression';
    end if;
  end loop;
end;
$test$;
rollback;
