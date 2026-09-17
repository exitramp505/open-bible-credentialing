-- Private applicant-upload storage. Restricted reports use a separate bucket with no browser policies.
insert into storage.buckets (id, name, public)
values
  ('credentialing-uploads', 'credentialing-uploads', false),
  ('credentialing-restricted', 'credentialing-restricted', false)
on conflict (id) do update set public = excluded.public;

-- Applicant file paths: {auth.uid()}/{person_id}/{application_id}/filename
create policy "applicant_upload_own_files"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'credentialing-uploads'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and array_length(storage.foldername(name), 1) >= 3
  and exists (
    select 1
    from public.people p
    join public.credential_applications a on a.person_id = p.id
    where p.id::text = (storage.foldername(name))[2]
      and a.id::text = (storage.foldername(name))[3]
      and p.user_id = (select auth.uid())
  )
);

create policy "applicant_read_own_files"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'credentialing-uploads'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.people p
    join public.credential_applications a on a.person_id = p.id
    where p.id::text = (storage.foldername(name))[2]
      and a.id::text = (storage.foldername(name))[3]
      and p.user_id = (select auth.uid())
  )
);

create policy "applicant_update_own_files"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'credentialing-uploads'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.people p
    join public.credential_applications a on a.person_id = p.id
    where p.id::text = (storage.foldername(name))[2]
      and a.id::text = (storage.foldername(name))[3]
      and p.user_id = (select auth.uid())
  )
)
with check (
  bucket_id = 'credentialing-uploads'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.people p
    join public.credential_applications a on a.person_id = p.id
    where p.id::text = (storage.foldername(name))[2]
      and a.id::text = (storage.foldername(name))[3]
      and p.user_id = (select auth.uid())
  )
);

create policy "applicant_delete_own_files"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'credentialing-uploads'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.people p
    join public.credential_applications a on a.person_id = p.id
    where p.id::text = (storage.foldername(name))[2]
      and a.id::text = (storage.foldername(name))[3]
      and p.user_id = (select auth.uid())
  )
);

-- Regional/national staff may read applicant uploads for applications in their scope.
create policy "staff_read_scoped_uploads"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'credentialing-uploads'
  and exists (
    select 1
    from public.credential_applications a
    where a.id::text = (storage.foldername(name))[3]
      and (
        app_private.user_is_national_admin()
        or app_private.user_has_role('credentialing_manager', a.region_id)
        or app_private.user_has_role('red', a.region_id)
        or app_private.user_has_role('regional_administrator', a.region_id)
        or app_private.user_has_role('doctrinal_reviewer', a.region_id)
        or app_private.user_has_role('interview_coordinator', a.region_id)
        or (a.district_id is not null and app_private.user_has_role('district_director', a.region_id, a.district_id))
      )
  )
);

-- No authenticated policies are intentionally created for credentialing-restricted.
-- Access to restricted background/exception documents must be through trusted server code and signed URLs.
