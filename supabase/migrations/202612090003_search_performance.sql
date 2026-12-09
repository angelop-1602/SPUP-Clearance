-- Phase 3A: additive search indexes, preserving existing staff authorization.
-- Review and run in staging first. Ordinary CREATE INDEX can block writes.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '5min';

create extension if not exists pg_trgm with schema extensions;

-- Supabase commonly installs extensions in extensions, but an existing
-- pg_trgm installation may reside in another schema. Resolve its actual
-- operator-class namespace instead of relying on the session search_path.
do $migration$
declare
  trgm_schema text;
  column_name text;
begin
  select n.nspname into strict trgm_schema
  from pg_catalog.pg_extension e
  join pg_catalog.pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pg_trgm';

  foreach column_name in array array['name', 'student_id', 'email', 'research_title'] loop
    execute format(
      'create index if not exists %I on public.submissions using gin (%I %I.gin_trgm_ops)',
      'submissions_' || column_name || '_trgm_idx', column_name, trgm_schema
    );
  end loop;

  -- Coordinator lookup retains its existing lower-case substring semantics.
  foreach column_name in array array['name', 'student_id'] loop
    execute format(
      'create index if not exists %I on public.submissions using gin (lower(%I) %I.gin_trgm_ops)',
      'submissions_lower_' || column_name || '_trgm_idx', column_name, trgm_schema
    );
  end loop;
end;
$migration$;

create index if not exists submissions_status_date_id_idx
  on public.submissions (status, submitted_at desc, id desc);
create index if not exists submissions_research_type_date_id_idx
  on public.submissions (research_type, submitted_at desc, id desc);
create index if not exists submissions_name_date_id_idx
  on public.submissions (name, submitted_at desc, id desc);

-- Replace strpos with index-compatible LIKE on the same lower-case values.
-- Escape backslash, percent and underscore so user input stays literal.
-- Preserve the existing RPC signature, six-column projection and 25-row cap.
create or replace function public.search_clearance_submissions(search_term text)
returns table (id text, name text, student_id text, level text, status text, submitted_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $function$
  select s.id, s.name, s.student_id, s.level, s.status, s.submitted_at
  from public.submissions s
  cross join lateral (
    select '%' || replace(replace(replace(lower(search_term), chr(92), chr(92) || chr(92)),
      '%', chr(92) || '%'), '_', chr(92) || '_') || '%' as pattern
  ) q
  where lower(s.name) like q.pattern escape E'\\'
     or lower(s.student_id) like q.pattern escape E'\\'
  order by s.submitted_at desc, s.id desc
  limit 25
$function$;
revoke all on function public.search_clearance_submissions(text) from public, anon, authenticated;
grant execute on function public.search_clearance_submissions(text) to service_role;

analyze public.submissions;
commit;
