begin;

create table if not exists public.coordinator_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);
alter table public.coordinator_users enable row level security;
revoke all on public.coordinator_users from anon, authenticated;
grant select on public.coordinator_users to service_role;

-- Staff writes go through the role-checked application routes.
drop policy if exists "Admins can update submissions" on public.submissions;
drop policy if exists "Admins can delete submissions" on public.submissions;
revoke all on public.admin_users from anon, authenticated;
revoke all on public.submissions from anon, authenticated;
grant select on public.admin_users to authenticated, service_role;
grant select on public.submissions to authenticated;
grant select, insert, update, delete on public.submissions to service_role;

alter table public.submissions add column if not exists version integer not null default 0;
create index if not exists submissions_submitted_at_id_idx
  on public.submissions (submitted_at desc, id desc);

create or replace function public.list_clearance_submissions(
  before_time timestamptz default null, before_id text default null
)
returns setof public.submissions
language sql
stable
security invoker
set search_path = ''
as $$
  select s.* from public.submissions s
  where before_time is null or (s.submitted_at, s.id) < (before_time, before_id)
  order by s.submitted_at desc, s.id desc
  limit 500
$$;
revoke all on function public.list_clearance_submissions(timestamptz, text) from public, anon, authenticated;
grant execute on function public.list_clearance_submissions(timestamptz, text) to service_role;

create or replace function public.search_clearance_submissions(search_term text)
returns table (id text, name text, student_id text, level text, status text, submitted_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.id, s.name, s.student_id, s.level, s.status, s.submitted_at
  from public.submissions s
  where strpos(lower(s.name), lower(search_term)) > 0
     or strpos(lower(s.student_id), lower(search_term)) > 0
  order by s.submitted_at desc, s.id desc
  limit 25
$$;
revoke all on function public.search_clearance_submissions(text) from public, anon, authenticated;
grant execute on function public.search_clearance_submissions(text) to service_role;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  new.version = old.version + 1;
  return new;
end;
$$;

update storage.buckets
set public = false,
    file_size_limit = 52428800,
    allowed_mime_types = array['application/zip']
where id = 'submission-files';

create table if not exists public.clearance_rate_limits (
  scope text not null,
  client_key text not null,
  window_start timestamptz not null,
  hits integer not null,
  primary key (scope, client_key, window_start)
);
create index if not exists clearance_rate_limits_window_idx on public.clearance_rate_limits (window_start);
alter table public.clearance_rate_limits enable row level security;
revoke all on public.clearance_rate_limits from anon, authenticated;
grant select, insert, update, delete on public.clearance_rate_limits to service_role;

create or replace function public.consume_clearance_rate_limit(
  scope text, client_key text, client_limit integer, global_limit integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  bucket_start timestamptz := date_trunc('minute', statement_timestamp());
  consumed integer;
begin
  if random() < 0.01 then
    delete from public.clearance_rate_limits r
    where r.window_start < bucket_start - interval '1 hour';
  end if;

  if client_key is not null then
    insert into public.clearance_rate_limits as r values (scope, client_key, bucket_start, 1)
    on conflict on constraint clearance_rate_limits_pkey do update set hits = r.hits + 1
      where r.hits < client_limit
    returning hits into consumed;
    if consumed is null then return false; end if;
  end if;

  insert into public.clearance_rate_limits as r values (scope, '*', bucket_start, 1)
  on conflict on constraint clearance_rate_limits_pkey do update set hits = r.hits + 1
    where r.hits < global_limit
  returning hits into consumed;
  return consumed is not null;
end;
$$;
revoke all on function public.consume_clearance_rate_limit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_clearance_rate_limit(text, text, integer, integer) to service_role;

-- Keep accepted IDs across deletion so an in-flight retry cannot recreate a row.
create table if not exists public.clearance_receipts (
  submission_id text primary key,
  accepted_at timestamptz not null default now()
);
alter table public.clearance_receipts enable row level security;
revoke all on public.clearance_receipts from anon, authenticated;
grant select, insert on public.clearance_receipts to service_role;

create or replace function public.finalize_clearance_submission(payload jsonb)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  claimed_id text;
  submission public.submissions;
begin
  submission := jsonb_populate_record(null::public.submissions, payload);
  insert into public.clearance_receipts (submission_id) values (submission.id)
  on conflict do nothing returning submission_id into claimed_id;

  if claimed_id is null then
    return exists (select 1 from public.submissions s where s.id = submission.id);
  end if;

  insert into public.submissions (
    id, level, name, email, student_id, adviser, course, graduation_month,
    graduation_year, research_title, research_type, group_members, file_list,
    zip_path, leader_cleared
  ) values (
    submission.id, submission.level, submission.name, submission.email,
    submission.student_id, submission.adviser, submission.course,
    submission.graduation_month, submission.graduation_year, submission.research_title,
    submission.research_type, submission.group_members, submission.file_list,
    submission.zip_path, submission.leader_cleared
  );
  return true;
end;
$$;
revoke all on function public.finalize_clearance_submission(jsonb) from public, anon, authenticated;
grant execute on function public.finalize_clearance_submission(jsonb) to service_role;

-- Storage and Postgres commit separately. Queue obsolete objects with the row change.
create table if not exists public.submission_archive_cleanup (
  zip_path text primary key,
  submission_id text not null,
  queued_at timestamptz not null default now()
);
create index if not exists submission_archive_cleanup_id_idx
  on public.submission_archive_cleanup (submission_id);
create index if not exists submissions_zip_path_idx on public.submissions (zip_path) where zip_path is not null;
alter table public.submission_archive_cleanup enable row level security;
revoke all on public.submission_archive_cleanup from anon, authenticated;
grant select, insert, delete on public.submission_archive_cleanup to service_role;

create or replace function public.queue_submission_archive_cleanup()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.zip_path is not null and (tg_op = 'DELETE' or old.zip_path is distinct from new.zip_path) then
    insert into public.submission_archive_cleanup (zip_path, submission_id)
    values (old.zip_path, old.id) on conflict do nothing;
  end if;
  return null;
end;
$$;
drop trigger if exists queue_submission_archive_cleanup on public.submissions;
create trigger queue_submission_archive_cleanup
after update of zip_path or delete on public.submissions
for each row execute function public.queue_submission_archive_cleanup();

commit;
