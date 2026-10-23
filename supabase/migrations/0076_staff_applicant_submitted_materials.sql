-- Expose submitted applicant materials only to staff already permitted to
-- open the matching credentialing file. Never expose applicant drafts here.
create or replace function public.current_staff_applicant_materials(p_application_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  v_materials jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not app_private.current_staff_can_view_application(p_application_id) then
    return null;
  end if;

  select jsonb_build_object(
    'applicationStatus',coalesce((
      select fs.status from public.form_submissions fs
      join public.form_templates ft on ft.id=fs.form_template_id
      where fs.application_id=a.id and ft.form_key='ministerial_credentials_application'
      order by fs.submitted_at desc nulls last,fs.updated_at desc limit 1
    ),'not_started'),
    'applicationSubmittedAt',(
      select fs.submitted_at from public.form_submissions fs
      join public.form_templates ft on ft.id=fs.form_template_id
      where fs.application_id=a.id and ft.form_key='ministerial_credentials_application'
        and fs.status='submitted'
      order by fs.submitted_at desc nulls last limit 1
    ),
    'applicationAnswers',coalesce((
      select fs.answers from public.form_submissions fs
      join public.form_templates ft on ft.id=fs.form_template_id
      where fs.application_id=a.id and ft.form_key='ministerial_credentials_application'
        and fs.status='submitted'
      order by fs.submitted_at desc nulls last limit 1
    ),'{}'::jsonb),
    'documents',coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'storagePath',o.name,
          'fileName',split_part(o.name,'/',4),
          'kind',split_part(split_part(o.name,'/',4),'__',1),
          'uploadedAt',o.created_at,
          'sizeBytes',o.metadata->>'size'
        )
        order by o.created_at desc
      )
      from storage.objects o
      join public.people owner on owner.id=a.person_id
      where o.bucket_id='credentialing-uploads'
        and owner.user_id is not null
        and o.name like owner.user_id::text||'/'||owner.id::text||'/'||a.id::text||'/%'
    ),'[]'::jsonb)
  ) into v_materials
  from public.credential_applications a where a.id=p_application_id;
  return v_materials;
end;
$$;
revoke execute on function public.current_staff_applicant_materials(uuid) from public,anon;
grant execute on function public.current_staff_applicant_materials(uuid) to authenticated;