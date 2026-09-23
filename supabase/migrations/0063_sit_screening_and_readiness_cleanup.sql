-- Align the Pathway 2026.1 SIT step with its native screening workflow and
-- remove duplicate publish-readiness findings for external-link steps.

do $$
declare
  v_draft uuid;
  v_step uuid;
begin
  select id into v_draft
  from public.pathway_versions
  where version_label='2026.1'
    and status='draft'
    and draft_kind='correction'
  order by revision_number desc
  limit 1;

  if v_draft is null then
    raise exception 'Pathway 2026.1 correction draft not found';
  end if;

  select st.id into v_step
  from public.pathway_steps st
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where ps.pathway_version_id=v_draft
    and ps.section_key='information_forms'
    and st.step_key='sit_waiver';

  if v_step is null then
    raise exception 'SIT Waiver pathway step not found';
  end if;

  update public.pathway_steps
  set title='Secular Income Tithe Waiver',
      description='Complete the three-question eligibility screening. The native workflow will determine whether a waiver applies and will show the application only when all eligibility conditions are met.',
      requirement_mode='required',
      visibility_rule='{}'::jsonb,
      config=(coalesce(config,'{}'::jsonb)-'externalUrl')||jsonb_build_object('nativeRoute','/me/sit-waiver'),
      updated_at=now()
  where id=v_step;

  perform app_private.record_pathway_admin_event(
    v_draft,
    'sit_screening_workflow_aligned',
    jsonb_build_object(
      'stepId',v_step,
      'reason','Every applicant completes the native eligibility screening; the native workflow determines applicable versus not applicable.',
      'nativeRoute','/me/sit-waiver'
    )
  );
end;
$$;

create or replace function app_private.pathway_action_destination_blockers(
  p_version_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_blockers jsonb:='[]'::jsonb;
  v_step record;
  v_native text;
  v_external text;
  v_link_block_count int;
begin
  for v_step in
    select
      ps.id as section_id,
      ps.title as section_title,
      st.id as step_id,
      st.title as step_title,
      st.step_type,
      st.owner_kind,
      st.config
    from public.pathway_sections ps
    join public.pathway_steps st on st.pathway_section_id=ps.id
    where ps.pathway_version_id=p_version_id
      and ps.archived_at is null
      and ps.is_enabled
      and st.archived_at is null
      and st.is_enabled
      and st.owner_kind in ('applicant','shared')
      and st.step_type in ('form','upload','payment','assessment','external_link')
  loop
    v_native:=nullif(trim(coalesce(v_step.config->>'nativeRoute','')),'');
    v_external:=nullif(trim(coalesce(v_step.config->>'externalUrl','')),'');
    v_link_block_count:=0;

    if v_step.step_type='external_link' then
      select count(*) into v_link_block_count
      from public.pathway_step_blocks b
      where b.pathway_step_id=v_step.step_id
        and b.archived_at is null
        and b.block_type='link'
        and nullif(trim(coalesce(b.content->>'url','')),'') is not null;
    end if;

    if v_native is not null and v_external is not null then
      v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
        'code','applicant_step_has_multiple_destinations',
        'severity','blocker',
        'sectionId',v_step.section_id,
        'sectionTitle',v_step.section_title,
        'stepId',v_step.step_id,
        'stepTitle',v_step.step_title,
        'message',format('Applicant step "%s" has more than one action destination.',v_step.step_title)
      ));
    elsif v_native is null and v_external is null and v_link_block_count=0 then
      v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
        'code','applicant_step_missing_action_destination',
        'severity','blocker',
        'sectionId',v_step.section_id,
        'sectionTitle',v_step.section_title,
        'stepId',v_step.step_id,
        'stepTitle',v_step.step_title,
        'message',format('Applicant step "%s" does not have a native workflow or external destination.',v_step.step_title)
      ));
    end if;
  end loop;

  return v_blockers;
end;
$$;

revoke all on function app_private.pathway_action_destination_blockers(uuid) from public,anon,authenticated;
grant execute on function app_private.pathway_action_destination_blockers(uuid) to service_role;

create or replace function app_private.pathway_version_validation_with_actions(
  p_version_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_base jsonb;
  v_extra jsonb;
  v_base_blockers jsonb;
  v_blockers jsonb;
begin
  v_base:=app_private.pathway_version_validation(p_version_id);
  v_extra:=app_private.pathway_action_destination_blockers(p_version_id);

  select coalesce(jsonb_agg(item),'[]'::jsonb)
  into v_base_blockers
  from jsonb_array_elements(coalesce(v_base->'blockers','[]'::jsonb)) item
  where item->>'code'<>'external_link_step_missing_url';

  v_blockers:=coalesce(v_base_blockers,'[]'::jsonb)||coalesce(v_extra,'[]'::jsonb);

  return v_base||jsonb_build_object(
    'ready',jsonb_array_length(v_blockers)=0,
    'blockerCount',jsonb_array_length(v_blockers),
    'blockers',v_blockers
  );
end;
$$;

revoke all on function app_private.pathway_version_validation_with_actions(uuid) from public,anon,authenticated;
grant execute on function app_private.pathway_version_validation_with_actions(uuid) to service_role;
