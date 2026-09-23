-- Extend publish-readiness validation to applicant workflow destinations.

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

    if v_native is null and v_external is null then
      v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
        'code','applicant_step_missing_action_destination',
        'severity','blocker',
        'sectionId',v_step.section_id,
        'sectionTitle',v_step.section_title,
        'stepId',v_step.step_id,
        'stepTitle',v_step.step_title,
        'message',format('Applicant step "%s" does not have a native workflow or external destination.',v_step.step_title)
      ));
    elsif v_native is not null and v_external is not null then
      v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
        'code','applicant_step_has_multiple_destinations',
        'severity','blocker',
        'sectionId',v_step.section_id,
        'sectionTitle',v_step.section_title,
        'stepId',v_step.step_id,
        'stepTitle',v_step.step_title,
        'message',format('Applicant step "%s" has more than one action destination.',v_step.step_title)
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
  v_blockers jsonb;
begin
  v_base:=app_private.pathway_version_validation(p_version_id);
  v_extra:=app_private.pathway_action_destination_blockers(p_version_id);
  v_blockers:=coalesce(v_base->'blockers','[]'::jsonb)||coalesce(v_extra,'[]'::jsonb);

  return v_base||jsonb_build_object(
    'ready',jsonb_array_length(v_blockers)=0,
    'blockerCount',jsonb_array_length(v_blockers),
    'blockers',v_blockers
  );
end;
$$;

revoke all on function app_private.pathway_version_validation_with_actions(uuid) from public,anon,authenticated;
grant execute on function app_private.pathway_version_validation_with_actions(uuid) to service_role;

create or replace function public.current_pathway_version_validation(
  p_version_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.current_user_can_manage_pathways() then
    raise exception 'Only a master administrator can validate pathway versions';
  end if;

  return app_private.pathway_version_validation_with_actions(p_version_id);
end;
$$;

revoke all on function public.current_pathway_version_validation(uuid) from public,anon;
grant execute on function public.current_pathway_version_validation(uuid) to authenticated;

create or replace function public.publish_pathway_version(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid:=(select auth.uid());
  v_version public.pathway_versions%rowtype;
  v_validation jsonb;
  v_moved int:=0;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  perform app_private.require_draft_pathway_version(p_version_id);

  select * into v_version from public.pathway_versions where id=p_version_id;
  v_validation:=app_private.pathway_version_validation_with_actions(p_version_id);

  if coalesce((v_validation->>'blockerCount')::int,0)>0 then
    raise exception 'This pathway is not ready to publish. Resolve % publish blocker(s) first.',
      (v_validation->>'blockerCount')::int;
  end if;

  update public.pathway_versions
  set status='retired',updated_at=now()
  where pathway_id=v_version.pathway_id
    and status='published'
    and id<>p_version_id;

  update public.pathway_versions
  set status='published',published_at=now(),published_by=v_actor,updated_at=now()
  where id=p_version_id;

  if v_version.draft_kind='correction' then
    update public.credential_applications a
    set pathway_version_id=p_version_id,updated_at=now()
    where exists(
      select 1
      from public.pathway_versions old
      where old.id=a.pathway_version_id
        and old.pathway_id=v_version.pathway_id
        and old.version_label=v_version.version_label
        and old.id<>p_version_id
    );
    get diagnostics v_moved=row_count;
  end if;

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(p_version_id,v_actor,
    case when v_version.draft_kind='correction' then 'correction_published' else 'version_published' end,
    jsonb_build_object(
      'versionLabel',v_version.version_label,
      'revisionNumber',v_version.revision_number,
      'draftKind',v_version.draft_kind,
      'note',v_version.change_notes,
      'applicationsUpdated',v_moved,
      'validationWarnings',coalesce((v_validation->>'warningCount')::int,0)
    )
  );
end;
$$;

revoke all on function public.publish_pathway_version(uuid) from public,anon;
grant execute on function public.publish_pathway_version(uuid) to authenticated;
