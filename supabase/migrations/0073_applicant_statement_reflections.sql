-- Meaningful responses for all five Our Statements lessons, independently
-- required at completion. Formal policy affirmations remain in the application.
create table public.applicant_statement_reflections (
 application_id uuid not null references public.credential_applications(id) on delete cascade,
 step_key text not null check (step_key in ('open_bible_manual','our_statements','statement_of_faith','official_statements','ministerial_standards')),
 reflection_text text not null default '' check (char_length(reflection_text)<=4000),
 questions_text text not null default '' check (char_length(questions_text)<=2500),
 updated_at timestamptz not null default now(),
 primary key (application_id,step_key)
);
alter table public.applicant_statement_reflections enable row level security;
revoke all on public.applicant_statement_reflections from public,anon,authenticated;
grant all on public.applicant_statement_reflections to service_role;

create or replace function public.current_applicant_statement_reflection(p_step_key text)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_application_id uuid; v_row public.applicant_statement_reflections%rowtype;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 v_application_id:=app_private.current_applicant_pathway_application();
 if v_application_id is null then raise exception 'No active credentialing application'; end if;
 if p_step_key not in ('open_bible_manual','our_statements','statement_of_faith','official_statements','ministerial_standards')
   or not exists(
    select 1 from public.credential_applications a
    join public.pathway_sections ps on ps.pathway_version_id=a.pathway_version_id
    join public.pathway_steps st on st.pathway_section_id=ps.id
    where a.id=v_application_id and ps.section_key='our_statements'
      and st.step_key=p_step_key and ps.is_enabled and st.is_enabled
      and ps.archived_at is null and st.archived_at is null
      and st.owner_kind in ('applicant','shared')
   )
 then raise exception 'Statement lesson unavailable'; end if;
 select * into v_row from public.applicant_statement_reflections
 where application_id=v_application_id and step_key=p_step_key;
 return jsonb_build_object('reflection',coalesce(v_row.reflection_text,''),
  'questions',coalesce(v_row.questions_text,''),'updatedAt',v_row.updated_at);
end;
$$;
revoke all on function public.current_applicant_statement_reflection(text) from public,anon,authenticated;
grant execute on function public.current_applicant_statement_reflection(text) to authenticated,service_role;

create or replace function public.save_applicant_statement_reflection(p_step_key text,p_reflection text,p_questions text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_application_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 v_application_id:=app_private.current_applicant_pathway_application();
 if v_application_id is null then raise exception 'No active credentialing application'; end if;
 if p_step_key not in ('open_bible_manual','our_statements','statement_of_faith','official_statements','ministerial_standards')
   or not exists(
    select 1 from public.credential_applications a
    join public.pathway_sections ps on ps.pathway_version_id=a.pathway_version_id
    join public.pathway_steps st on st.pathway_section_id=ps.id
    where a.id=v_application_id and ps.section_key='our_statements'
      and st.step_key=p_step_key and ps.is_enabled and st.is_enabled
      and ps.archived_at is null and st.archived_at is null
      and st.owner_kind in ('applicant','shared')
   )
 then raise exception 'Statement lesson unavailable'; end if;
 if char_length(coalesce(p_reflection,''))>4000 or char_length(coalesce(p_questions,''))>2500
 then raise exception 'Your response is too long'; end if;
 if char_length(trim(coalesce(p_reflection,'')))<12 and exists(
   select 1 from public.applicant_pathway_step_progress
   where application_id=v_application_id and section_key='our_statements'
     and step_key=p_step_key and status='complete'
 ) then raise exception 'A completed lesson must keep a meaningful reflection'; end if;
 insert into public.applicant_statement_reflections(application_id,step_key,reflection_text,questions_text,updated_at)
 values(v_application_id,p_step_key,coalesce(p_reflection,''),coalesce(p_questions,''),now())
 on conflict(application_id,step_key) do update set
 reflection_text=excluded.reflection_text,questions_text=excluded.questions_text,updated_at=excluded.updated_at;
 return jsonb_build_object('saved',true,'updatedAt',now());
end;
$$;
revoke all on function public.save_applicant_statement_reflection(text,text,text) from public,anon,authenticated;
grant execute on function public.save_applicant_statement_reflection(text,text,text) to authenticated,service_role;

create or replace function public.current_staff_statement_reflections(p_application_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_region uuid; v_results jsonb;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 select a.region_id into v_region
 from public.credential_applications a
 join public.user_accounts u on u.id=(select auth.uid()) and u.status='active'
 where a.id=p_application_id;
 if not found or not (
    app_private.user_is_national_admin()
    or app_private.user_has_role('credentialing_manager',v_region)
    or app_private.user_has_role('regional_administrator',v_region)
    or app_private.user_has_role('red',v_region)
 ) then raise exception 'You cannot view this applicant response'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'stepKey',st.step_key,'title',st.title,'reflection',coalesce(r.reflection_text,''),
  'questions',coalesce(r.questions_text,''),'updatedAt',r.updated_at,
  'complete',exists(
    select 1 from public.applicant_pathway_step_progress progress
    where progress.application_id=a.id and progress.section_key='our_statements'
      and progress.step_key=st.step_key and progress.status='complete'
  )
 ) order by st.sort_order),'[]'::jsonb) into v_results
 from public.credential_applications a
 join public.pathway_sections ps on ps.pathway_version_id=a.pathway_version_id
   and ps.section_key='our_statements' and ps.is_enabled and ps.archived_at is null
 join public.pathway_steps st on st.pathway_section_id=ps.id and st.is_enabled
   and st.archived_at is null
   and st.step_key in ('open_bible_manual','our_statements','statement_of_faith','official_statements','ministerial_standards')
 left join public.applicant_statement_reflections r on r.application_id=a.id and r.step_key=st.step_key
 where a.id=p_application_id;
 return v_results;
end;
$$;
revoke all on function public.current_staff_statement_reflections(uuid) from public,anon,authenticated;
grant execute on function public.current_staff_statement_reflections(uuid) to authenticated,service_role;

-- Server-side guard on step completion, not just UI validation.
CREATE OR REPLACE FUNCTION public.complete_applicant_pathway_step(p_section_key text, p_step_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  if v_step.requirement_mode='conditional'
    and not app_private.pathway_visibility_rule_matches(v_application_id,v_step.visibility_rule)
  then
    raise exception 'This conditional pathway step is not currently available';
  end if;

  if v_step.step_type not in ('content','video','external_link','acknowledgement') then
    raise exception 'This requirement is completed through its dedicated workflow';
  end if;

  if p_section_key='our_statements'
    and p_step_key in ('open_bible_manual','our_statements','statement_of_faith','official_statements','ministerial_standards')
    and not exists (
      select 1 from public.applicant_statement_reflections r
      where r.application_id=v_application_id and r.step_key=p_step_key
        and char_length(trim(r.reflection_text))>=12
    )
  then raise exception 'Write a short reflection about this reading before continuing'; end if;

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
$function$;
