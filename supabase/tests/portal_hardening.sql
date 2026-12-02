-- Run in an isolated development database after applying the schema and migration.
begin;

do $$
declare
  receipt_id constant text := 'SPUP_Clearance_2099_PORTALHARDENINGTEST1';
  archive_path constant text := 'synthetic-tests/archive.zip';
  fixture jsonb;
  current_version integer;
begin
  if has_table_privilege('authenticated', 'public.submissions', 'update')
     or has_table_privilege('authenticated', 'public.submissions', 'delete')
     or has_function_privilege('anon', 'public.finalize_clearance_submission(jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.consume_clearance_rate_limit(text,text,integer,integer)', 'execute')
     or has_function_privilege('authenticated', 'public.search_clearance_submissions(text)', 'execute')
     or has_function_privilege('authenticated', 'public.list_clearance_submissions(timestamptz,text)', 'execute') then
    raise exception 'Expected server-only database boundaries';
  end if;

  if not public.consume_clearance_rate_limit('synthetic-test', 'one', 1, 2) or
     public.consume_clearance_rate_limit('synthetic-test', 'one', 1, 2) or
     not public.consume_clearance_rate_limit('synthetic-test', 'two', 1, 2) or
     public.consume_clearance_rate_limit('synthetic-test', 'three', 1, 2) then
    raise exception 'Expected per-client and shared rate limits';
  end if;

  fixture := jsonb_build_object(
    'id', receipt_id, 'level', 'grad', 'name', 'Synthetic student', 'email', 'test@example.invalid',
    'student_id', 'TEST-1', 'adviser', '', 'course', 'Synthetic program',
    'graduation_month', 'May', 'graduation_year', '2099', 'research_title', '',
    'research_type', 'Not Applicable', 'group_members', '[]'::jsonb,
    'file_list', jsonb_build_array('example.pdf'), 'zip_path', archive_path
  );

  if not public.finalize_clearance_submission(fixture) or not public.finalize_clearance_submission(fixture) then
    raise exception 'Expected idempotent finalization';
  end if;
  if (select count(*) from public.submissions where id = receipt_id) <> 1 then
    raise exception 'More than one row persisted for the same receipt';
  end if;
  if not exists (select 1 from public.search_clearance_submissions('TEST-1') where id = receipt_id)
     or exists (select 1 from public.search_clearance_submissions('%') where id = receipt_id) then
    raise exception 'Coordinator lookup must match literal text';
  end if;

  update public.submissions set status = 'Cleared' where id = receipt_id
  returning version into current_version;
  if current_version <> 1 then raise exception 'Expected an incremented write version'; end if;

  update public.submissions set zip_path = null where id = receipt_id;
  if not exists (
    select 1 from public.submission_archive_cleanup
    where zip_path = archive_path and submission_id = receipt_id
  ) then
    raise exception 'Archive cleanup was not recorded in the row transaction';
  end if;

  delete from public.submissions where id = receipt_id;
  if public.finalize_clearance_submission(fixture) then raise exception 'A replay restored a deleted row'; end if;
end;
$$;

rollback;
