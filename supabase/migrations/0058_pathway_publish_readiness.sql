-- Publish-readiness validation for Pathway Builder drafts.
-- Prevents a Master Administrator from publishing a visibly incomplete or misconfigured pathway.

create or replace function app_private.pathway_version_validation(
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
  v_warnings jsonb:='[]'::jsonb;
  v_section record;
  v_step record;
  v_block record;
  v_active_step_count int;
  v_content_count int;
  v_required_resource_count int;
begin
  if not exists(select 1 from public.pathway_versions where id=p_version_id) then
    raise exception 'Pathway version not found';
  end if;

  if not exists(
    select 1
    from public.pathway_sections ps
    where ps.pathway_version_id=p_version_id
      and ps.archived_at is null
      and ps.is_enabled
  ) then
    v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
      'code','no_enabled_sections',
      'severity','blocker',
      'message','Enable at least one pathway section before publishing.'
    ));
  end if;

  for v_section in
    select ps.id,ps.title
    from public.pathway_sections ps
    where ps.pathway_version_id=p_version_id
      and ps.archived_at is null
      and ps.is_enabled
    order by ps.sort_order
  loop
    select count(*) into v_active_step_count
    from public.pathway_steps st
    where st.pathway_section_id=v_section.id
      and st.archived_at is null
      and st.is_enabled;

    if v_active_step_count=0 then
      v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
        'code','section_has_no_enabled_steps',
        'severity','blocker',
        'sectionId',v_section.id,
        'sectionTitle',v_section.title,
        'message',format('Section "%s" has no enabled steps.',v_section.title)
      ));
    end if;

    for v_step in
      select st.*
      from public.pathway_steps st
      where st.pathway_section_id=v_section.id
        and st.archived_at is null
        and st.is_enabled
      order by st.sort_order
    loop
      if v_step.requirement_mode='conditional'
        and coalesce(v_step.visibility_rule,'{}'::jsonb)='{}'::jsonb
      then
        v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
          'code','conditional_step_missing_rule',
          'severity','blocker',
          'sectionId',v_section.id,
          'sectionTitle',v_section.title,
          'stepId',v_step.id,
          'stepTitle',v_step.title,
          'message',format('Conditional step "%s" does not have a visibility rule.',v_step.title)
        ));
      end if;

      if v_step.owner_kind in ('applicant','shared')
        and v_step.step_type in ('content','video','external_link','acknowledgement')
      then
        select count(*) into v_content_count
        from public.pathway_step_blocks b
        where b.pathway_step_id=v_step.id
          and b.archived_at is null;

        if v_step.step_type='content' and v_content_count=0
          and nullif(trim(coalesce(v_step.config->>'externalUrl','')),'') is null
        then
          v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
            'code','learning_step_has_no_content',
            'severity','blocker',
            'sectionId',v_section.id,
            'sectionTitle',v_section.title,
            'stepId',v_step.id,
            'stepTitle',v_step.title,
            'message',format('Applicant content step "%s" has no content.',v_step.title)
          ));
        elsif v_step.step_type='acknowledgement' then
          select count(*) into v_required_resource_count
          from public.pathway_step_blocks b
          where b.pathway_step_id=v_step.id
            and b.archived_at is null
            and b.block_type='acknowledgement';

          if v_required_resource_count=0 then
            v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
              'code','acknowledgement_step_missing_acknowledgement',
              'severity','blocker',
              'sectionId',v_section.id,
              'sectionTitle',v_section.title,
              'stepId',v_step.id,
              'stepTitle',v_step.title,
              'message',format('Acknowledgement step "%s" needs an acknowledgement content block.',v_step.title)
            ));
          end if;
        elsif v_step.step_type='video' then
          select count(*) into v_required_resource_count
          from public.pathway_step_blocks b
          where b.pathway_step_id=v_step.id
            and b.archived_at is null
            and b.block_type='video'
            and nullif(trim(coalesce(b.content->>'url','')),'') is not null;

          if v_required_resource_count=0
            and nullif(trim(coalesce(v_step.config->>'externalUrl','')),'') is null
          then
            v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
              'code','video_step_missing_video',
              'severity','blocker',
              'sectionId',v_section.id,
              'sectionTitle',v_section.title,
              'stepId',v_step.id,
              'stepTitle',v_step.title,
              'message',format('Video step "%s" does not have a video resource.',v_step.title)
            ));
          end if;
        elsif v_step.step_type='external_link' then
          select count(*) into v_required_resource_count
          from public.pathway_step_blocks b
          where b.pathway_step_id=v_step.id
            and b.archived_at is null
            and b.block_type='link'
            and nullif(trim(coalesce(b.content->>'url','')),'') is not null;

          if v_required_resource_count=0
            and nullif(trim(coalesce(v_step.config->>'externalUrl','')),'') is null
          then
            v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
              'code','external_link_step_missing_url',
              'severity','blocker',
              'sectionId',v_section.id,
              'sectionTitle',v_section.title,
              'stepId',v_step.id,
              'stepTitle',v_step.title,
              'message',format('External-link step "%s" does not have a destination URL.',v_step.title)
            ));
          end if;
        end if;
      end if;

      for v_block in
        select b.id,b.block_type,b.content
        from public.pathway_step_blocks b
        where b.pathway_step_id=v_step.id
          and b.archived_at is null
        order by b.sort_order
      loop
        if v_block.block_type in ('image','video','file','link')
          and nullif(trim(coalesce(v_block.content->>'url','')),'') is null
        then
          v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
            'code','content_block_missing_url',
            'severity','blocker',
            'sectionId',v_section.id,
            'sectionTitle',v_section.title,
            'stepId',v_step.id,
            'stepTitle',v_step.title,
            'blockId',v_block.id,
            'message',format('%s block in "%s" is missing its URL.',initcap(replace(v_block.block_type,'_',' ')),v_step.title)
          ));
        elsif v_block.block_type in ('heading','paragraph')
          and nullif(trim(coalesce(v_block.content->>'text','')),'') is null
        then
          v_warnings:=v_warnings||jsonb_build_array(jsonb_build_object(
            'code','content_block_blank_text',
            'severity','warning',
            'sectionId',v_section.id,
            'sectionTitle',v_section.title,
            'stepId',v_step.id,
            'stepTitle',v_step.title,
            'blockId',v_block.id,
            'message',format('%s block in "%s" is blank.',initcap(v_block.block_type),v_step.title)
          ));
        elsif v_block.block_type='checklist'
          and (
            jsonb_typeof(v_block.content->'items')<>'array'
            or jsonb_array_length(coalesce(v_block.content->'items','[]'::jsonb))=0
          )
        then
          v_warnings:=v_warnings||jsonb_build_array(jsonb_build_object(
            'code','checklist_has_no_items',
            'severity','warning',
            'sectionId',v_section.id,
            'sectionTitle',v_section.title,
            'stepId',v_step.id,
            'stepTitle',v_step.title,
            'blockId',v_block.id,
            'message',format('Checklist block in "%s" has no items.',v_step.title)
          ));
        end if;
      end loop;
    end loop;
  end loop;

  return jsonb_build_object(
    'versionId',p_version_id,
    'ready',jsonb_array_length(v_blockers)=0,
    'blockerCount',jsonb_array_length(v_blockers),
    'warningCount',jsonb_array_length(v_warnings),
    'blockers',v_blockers,
    'warnings',v_warnings
  );
end;
$$;

revoke all on function app_private.pathway_version_validation(uuid) from public,anon,authenticated;
grant execute on function app_private.pathway_version_validation(uuid) to service_role;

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

  return app_private.pathway_version_validation(p_version_id);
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
  v_validation:=app_private.pathway_version_validation(p_version_id);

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
