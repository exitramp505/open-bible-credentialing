-- Applicant-side native pathway content runtime.
-- Completion is keyed by stable section/step keys so same-label correction revisions preserve progress.

create table public.applicant_pathway_step_progress (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  section_key text not null,
  step_key text not null,
  status text not null default 'complete' check (status in ('complete')),
  completed_at timestamptz not null default now(),
  completed_by uuid references public.user_accounts(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(application_id,section_key,step_key)
);

alter table public.applicant_pathway_step_progress enable row level security;
revoke all on public.applicant_pathway_step_progress from public,anon,authenticated;
grant all on public.applicant_pathway_step_progress to service_role;

create or replace function app_private.current_applicant_pathway_application()
returns uuid
language sql
stable
security definer
set search_path=''
as $$
  select a.id
  from public.credential_applications a
  join public.people p on p.id=a.person_id
  where p.user_id=(select auth.uid())
    and a.workflow_state not in ('withdrawn','declined','archived')
  order by a.created_at desc
  limit 1;
$$;

revoke all on function app_private.current_applicant_pathway_application() from public,anon,authenticated;
grant execute on function app_private.current_applicant_pathway_application() to service_role;

create or replace function public.current_applicant_pathway()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_application_id uuid;
  v_version_id uuid;
  v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;

  v_application_id:=app_private.current_applicant_pathway_application();
  if v_application_id is null then return null; end if;

  select pathway_version_id into v_version_id
  from public.credential_applications
  where id=v_application_id;

  if v_version_id is null then return null; end if;

  select jsonb_build_object(
    'applicationId',v_application_id,
    'sections',coalesce(jsonb_agg(section_json order by section_order),'[]'::jsonb)
  )
  into v_result
  from (
    select ps.sort_order as section_order,
      jsonb_build_object(
        'sectionKey',ps.section_key,
        'title',ps.title,
        'description',ps.description,
        'steps',coalesce((
          select jsonb_agg(jsonb_build_object(
            'stepKey',st.step_key,
            'title',st.title,
            'description',st.description,
            'stepType',st.step_type,
            'ownerKind',st.owner_kind,
            'nativeRoute',nullif(st.config->>'nativeRoute',''),
            'externalUrl',nullif(st.config->>'externalUrl',''),
            'complete',exists(
              select 1
              from public.applicant_pathway_step_progress pr
              where pr.application_id=v_application_id
                and pr.section_key=ps.section_key
                and pr.step_key=st.step_key
                and pr.status='complete'
            ),
            'blocks',coalesce((
              select jsonb_agg(jsonb_build_object(
                'id',b.id,
                'blockType',b.block_type,
                'content',b.content,
                'sortOrder',b.sort_order
              ) order by b.sort_order)
              from public.pathway_step_blocks b
              where b.pathway_step_id=st.id
                and b.archived_at is null
            ),'[]'::jsonb)
          ) order by st.sort_order)
          from public.pathway_steps st
          where st.pathway_section_id=ps.id
            and st.archived_at is null
            and st.is_enabled
            and st.owner_kind in ('applicant','shared')
        ),'[]'::jsonb)
      ) as section_json
    from public.pathway_sections ps
    where ps.pathway_version_id=v_version_id
      and ps.archived_at is null
      and ps.is_enabled
  ) q;

  return v_result;
end;
$$;

revoke all on function public.current_applicant_pathway() from public,anon;
grant execute on function public.current_applicant_pathway() to authenticated;

create or replace function public.complete_applicant_pathway_step(
  p_section_key text,
  p_step_key text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_application_id uuid;
  v_version_id uuid;
  v_step public.pathway_steps%rowtype;
  v_section public.pathway_sections%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if nullif(trim(coalesce(p_section_key,'')),'') is null or nullif(trim(coalesce(p_step_key,'')),'') is null then
    raise exception 'Pathway step is required';
  end if;

  v_application_id:=app_private.current_applicant_pathway_application();
  if v_application_id is null then raise exception 'No active credentialing file is attached to this account'; end if;

  select pathway_version_id into v_version_id
  from public.credential_applications
  where id=v_application_id;

  select ps.* into v_section
  from public.pathway_sections ps
  where ps.pathway_version_id=v_version_id
    and ps.section_key=p_section_key
    and ps.archived_at is null
    and ps.is_enabled;

  if v_section.id is null then raise exception 'Pathway section is not available'; end if;

  select st.* into v_step
  from public.pathway_steps st
  where st.pathway_section_id=v_section.id
    and st.step_key=p_step_key
    and st.archived_at is null
    and st.is_enabled
    and st.owner_kind in ('applicant','shared');

  if v_step.id is null then raise exception 'Pathway step is not available'; end if;

  if v_step.step_type not in ('content','video','external_link','acknowledgement') then
    raise exception 'This requirement is completed through its dedicated workflow';
  end if;

  insert into public.applicant_pathway_step_progress(
    application_id,section_key,step_key,status,completed_by,completed_at,updated_at
  ) values(
    v_application_id,p_section_key,p_step_key,'complete',(select auth.uid()),now(),now()
  )
  on conflict(application_id,section_key,step_key) do update set
    status='complete',
    completed_by=excluded.completed_by,
    completed_at=now(),
    updated_at=now();

  return jsonb_build_object(
    'applicationId',v_application_id,
    'sectionKey',p_section_key,
    'stepKey',p_step_key,
    'complete',true
  );
end;
$$;

revoke all on function public.complete_applicant_pathway_step(text,text) from public,anon;
grant execute on function public.complete_applicant_pathway_step(text,text) to authenticated;
