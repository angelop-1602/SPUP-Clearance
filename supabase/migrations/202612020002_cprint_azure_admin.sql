begin;

create or replace function public.provision_cprint_azure_admin(target_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.admin_users (user_id, email)
  select u.id, 'cprint@spup.edu.ph'
  from auth.users u
  where u.id = target_user_id
    and lower(u.email) = 'cprint@spup.edu.ph'
    and exists (
      select 1
      from auth.identities i
      where i.user_id = u.id
        and i.provider = 'azure'
        and lower(i.identity_data ->> 'email') = 'cprint@spup.edu.ph'
        and i.identity_data ->> 'iss' = 'https://login.microsoftonline.com/6a4a8dbf-0327-42ea-b109-70ab6ef2ef43/v2.0'
        and i.identity_data -> 'email_verified' = 'true'::jsonb
        and i.identity_data #> '{custom_claims,xms_edov}' in ('true'::jsonb, '"true"'::jsonb, '"1"'::jsonb)
    )
  on conflict (user_id) do nothing;
$$;

revoke all on function public.provision_cprint_azure_admin(uuid) from public, anon, authenticated;
grant execute on function public.provision_cprint_azure_admin(uuid) to service_role;

commit;
