# Supabase setup and operations

## Initialize or upgrade

- For a fresh development project, run [schema.sql](schema.sql) followed by [the hardening migration](migrations/202612020001_portal_hardening.sql) in the Supabase SQL editor.
- For an existing project with the base schema, review and apply the hardening migration in staging first. It adds coordinator roles, write versions, service-only RPCs, rate counters, a cleanup queue, and indexes. It caps new ZIP uploads at 50 MB and leaves existing archive objects readable. Applying the migration revokes direct authenticated writes so application routes remain the authority.
- Back up the database and the Storage bucket before an approved production rollout. On a large dataset, evaluate index build time and lock impact in staging. The migration is transactional. For an application rollback, use the previous application only after reviewing the write restrictions and their impact. Keep the receipt and cleanup tables until queued work has been reconciled.
- Coordinate the application and database cutover. The old upload handler could rewrite bucket settings. After switching to the new application, verify that the bucket is private and that its size and MIME settings match the migration.
- Leave the project's PostgREST max rows at 500 or more. The admin list uses a 500-row database cursor, and Realtime relies on the `submissions` publication plus its administrator-only read policy.
- Ensure the Storage project's global object-size limit is at least 50 MB if the application should accept files up to its full limit. Storage applies the lower limit.

## Configure Microsoft sign-in

The application uses the existing Azure provider in Supabase Auth. In Supabase **Authentication → URL Configuration**, allow the app's exact callback URL, such as `http://localhost:3000/auth/callback` or `https://clearance.example.edu/auth/callback`. Use the same application origin for `APP_ORIGIN` if you set it. Microsoft Entra's redirect URI remains the Supabase Auth callback at `https://<project-ref>.supabase.co/auth/v1/callback`. [Supabase Azure sign-in documentation](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure)

Microsoft sign-in and staff authorization are separate. Match each staff role entry to the Supabase Auth UUID associated with the Microsoft identity. If an existing staff member receives a new Auth UUID, verify their identity before updating the role assignment.

### Automatic administrator access for CPRINT

Apply [the CPRINT administrator migration](migrations/202612020002_cprint_azure_admin.sql) after the portal hardening migration. Set the Supabase **Azure Tenant URL** to `https://login.microsoftonline.com/6a4a8dbf-0327-42ea-b109-70ab6ef2ef43` and add the optional `xms_edov` claim to the Microsoft Entra app's **ID token**. On Microsoft sign-in, the portal creates an administrator entry for `cprint@spup.edu.ph` when Supabase provides its Azure identity from that tenant with a verified email domain. Existing administrator assignments still use the allowlist. To permanently revoke this automatic access, disable the provisioning rule and remove the account's administrator entry. [Supabase Azure sign-in documentation](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure#guarding-against-unverified-email-domains)

## Provision roles

Create each staff account in Supabase Auth. Use the Auth user's UUID. An administrator can access both areas. A coordinator can search and has no administrator mutation or archive access.

```sql
insert into public.admin_users (user_id, email)
values ('ADMIN_AUTH_USER_UUID', 'admin@example.invalid')
on conflict (user_id) do update set email = excluded.email;

insert into public.coordinator_users (user_id, email)
values ('COORDINATOR_AUTH_USER_UUID', 'coordinator@example.invalid')
on conflict (user_id) do update set email = excluded.email;
```

Remove the relevant allowlist entry when a staff member leaves that role. Supabase Auth and the allowlist are checked on each protected API request. In Supabase, review existing Storage policies touching `submission-files` and retain private access through signed operations and the service role.

## Maintenance

- The application queues archive cleanup in the same transaction as record deletion or export with removal. It attempts cleanup immediately. A retry of the same export, or of a confirmed deletion for the removed record, processes the queue again. Monitor the count and age of rows in `public.submission_archive_cleanup`. Investigate failed items with an authorized Storage operator and use the Storage API for removal. After confirming no record references the object and confirming Storage removal, acknowledge the queue entry. Supabase's Storage metadata tables are unsuitable for deleting files.
- Unfinalized uploads can leave objects in the private bucket. Inventory orphan candidates by comparing Storage objects with active submissions and queued cleanup. Allow more than two hours for in-flight receipts and inspect candidate IDs before any removal. This repository does not schedule automatic orphan removal.
- Rate counters use hashed client addresses when configured to trust ingress and also enforce a shared per-minute quota. Review bursts during enrollment. Receipt records keep accepted IDs for retry protection, including after a row is deleted. Review their retention under local policy while preserving the two-hour receipt lifetime plus an operational buffer.
- Back up Postgres metadata and Storage objects separately. Restore both into an isolated project and check representative submission-to-archive mappings before trusting a restore. Limit access to backups and keep credentials out of logs.
- Run [the database regression checks](tests/portal_hardening.sql) in a development database. Validate actual signed uploads, Storage restrictions, roles, Realtime updates, and backups against the deployed Supabase environment before release.
