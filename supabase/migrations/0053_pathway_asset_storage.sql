-- Public, non-sensitive learning assets for the Pathway Builder.
-- Write access is Master-Administrator-only; public read is intentional for applicant learning content.

insert into storage.buckets(
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values(
  'pathway-assets',
  'pathway-assets',
  true,
  104857600,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf',
    'video/mp4',
    'video/webm',
    'audio/mpeg',
    'audio/mp4',
    'text/plain',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]::text[]
)
on conflict(id) do update set
  public=excluded.public,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types,
  updated_at=now();

drop policy if exists "pathway_assets_master_select" on storage.objects;
drop policy if exists "pathway_assets_master_insert" on storage.objects;
drop policy if exists "pathway_assets_master_update" on storage.objects;
drop policy if exists "pathway_assets_master_delete" on storage.objects;

create policy "pathway_assets_master_select"
on storage.objects
for select
to authenticated
using(
  bucket_id='pathway-assets'
  and app_private.current_user_can_manage_pathways()
);

create policy "pathway_assets_master_insert"
on storage.objects
for insert
to authenticated
with check(
  bucket_id='pathway-assets'
  and app_private.current_user_can_manage_pathways()
);

create policy "pathway_assets_master_update"
on storage.objects
for update
to authenticated
using(
  bucket_id='pathway-assets'
  and app_private.current_user_can_manage_pathways()
)
with check(
  bucket_id='pathway-assets'
  and app_private.current_user_can_manage_pathways()
);

create policy "pathway_assets_master_delete"
on storage.objects
for delete
to authenticated
using(
  bucket_id='pathway-assets'
  and app_private.current_user_can_manage_pathways()
);
