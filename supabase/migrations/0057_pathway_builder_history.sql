-- Pathway Builder activity history for Master Administrators.

create or replace function app_private.record_pathway_admin_event(
  p_version_id uuid,
  p_action text,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path=''
as $$
begin
  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(p_version_id,(select auth.uid()),p_action,coalesce(p_details,'{}'::jsonb));
end;
$$;

revoke all on function app_private.record_pathway_admin_event(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function app_private.record_pathway_admin_event(uuid,text,jsonb) to service_role;

create or replace function public.current_pathway_builder_history(
  p_version_id uuid,
  p_limit int default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.current_user_can_manage_pathways() then
    raise exception 'Only a master administrator can view pathway history';
  end if;

  if not exists(select 1 from public.pathway_versions where id=p_version_id) then
    raise exception 'Pathway version not found';
  end if;

  select coalesce(jsonb_agg(event_json order by event_at desc),'[]'::jsonb)
  into v_result
  from (
    select
      e.created_at as event_at,
      jsonb_build_object(
        'id',e.id,
        'action',e.action,
        'at',e.created_at,
        'details',e.details,
        'actorUserId',e.actor_user_id,
        'actorName',case
          when e.actor_user_id is null then 'System'
          else coalesce(nullif(ua.display_name,''),nullif(ua.email,''),'Administrator')
        end,
        'actorEmail',ua.email
      ) as event_json
    from public.pathway_admin_events e
    left join public.user_accounts ua on ua.id=e.actor_user_id
    where e.pathway_version_id=p_version_id
    order by e.created_at desc
    limit greatest(1,least(coalesce(p_limit,100),250))
  ) q;

  return v_result;
end;
$$;

revoke all on function public.current_pathway_builder_history(uuid,int) from public,anon;
grant execute on function public.current_pathway_builder_history(uuid,int) to authenticated;

create or replace function public.save_pathway_section(
  p_version_id uuid,
  p_section_id uuid,
  p_title text,
  p_description text default null,
  p_staff_phase_key text default 'applicant_requirements'
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_id uuid;
  v_order int;
  v_key text;
  v_action text;
begin
  perform app_private.require_draft_pathway_version(p_version_id);
  if nullif(trim(p_title),'') is null then raise exception 'Section title is required'; end if;

  if p_section_id is null then
    select coalesce(max(sort_order),0)+10 into v_order from public.pathway_sections where pathway_version_id=p_version_id;
    v_key:=lower(regexp_replace(trim(p_title),'[^a-zA-Z0-9]+','_','g'))||'_'||substr(replace(gen_random_uuid()::text,'-',''),1,6);
    insert into public.pathway_sections(pathway_version_id,section_key,title,description,staff_phase_key,sort_order)
    values(p_version_id,v_key,trim(p_title),nullif(trim(coalesce(p_description,'')),''),p_staff_phase_key,v_order)
    returning id into v_id;
    v_action:='section_created';
  else
    update public.pathway_sections
    set title=trim(p_title),
        description=nullif(trim(coalesce(p_description,'')),''),
        staff_phase_key=p_staff_phase_key,
        updated_at=now()
    where id=p_section_id and pathway_version_id=p_version_id
    returning id into v_id;
    if v_id is null then raise exception 'Section not found in this draft'; end if;
    v_action:='section_updated';
  end if;

  perform app_private.record_pathway_admin_event(
    p_version_id,
    v_action,
    jsonb_build_object('sectionId',v_id,'title',trim(p_title),'staffPhaseKey',p_staff_phase_key)
  );
  return v_id;
end;
$$;

revoke all on function public.save_pathway_section(uuid,uuid,text,text,text) from public,anon;
grant execute on function public.save_pathway_section(uuid,uuid,text,text,text) to authenticated;

create or replace function public.save_pathway_step(
  p_section_id uuid,
  p_step_id uuid,
  p_title text,
  p_description text default null,
  p_owner_kind text default 'applicant',
  p_step_type text default 'content',
  p_requirement_mode text default 'required'
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version_id uuid;
  v_id uuid;
  v_order int;
  v_key text;
  v_action text;
begin
  select pathway_version_id into v_version_id from public.pathway_sections where id=p_section_id;
  if v_version_id is null then raise exception 'Section not found'; end if;
  perform app_private.require_draft_pathway_version(v_version_id);
  if nullif(trim(p_title),'') is null then raise exception 'Step title is required'; end if;

  if p_step_id is null then
    select coalesce(max(sort_order),0)+10 into v_order from public.pathway_steps where pathway_section_id=p_section_id;
    v_key:=lower(regexp_replace(trim(p_title),'[^a-zA-Z0-9]+','_','g'))||'_'||substr(replace(gen_random_uuid()::text,'-',''),1,6);
    insert into public.pathway_steps(
      pathway_section_id,step_key,title,description,owner_kind,step_type,requirement_mode,sort_order
    ) values(
      p_section_id,v_key,trim(p_title),nullif(trim(coalesce(p_description,'')),''),p_owner_kind,p_step_type,p_requirement_mode,v_order
    ) returning id into v_id;
    v_action:='step_created';
  else
    update public.pathway_steps
    set title=trim(p_title),
        description=nullif(trim(coalesce(p_description,'')),''),
        owner_kind=p_owner_kind,
        step_type=p_step_type,
        requirement_mode=p_requirement_mode,
        updated_at=now()
    where id=p_step_id and pathway_section_id=p_section_id
    returning id into v_id;
    if v_id is null then raise exception 'Step not found in this section'; end if;
    v_action:='step_updated';
  end if;

  perform app_private.record_pathway_admin_event(
    v_version_id,
    v_action,
    jsonb_build_object(
      'stepId',v_id,
      'sectionId',p_section_id,
      'title',trim(p_title),
      'ownerKind',p_owner_kind,
      'stepType',p_step_type,
      'requirementMode',p_requirement_mode
    )
  );
  return v_id;
end;
$$;

revoke all on function public.save_pathway_step(uuid,uuid,text,text,text,text,text) from public,anon;
grant execute on function public.save_pathway_step(uuid,uuid,text,text,text,text,text) to authenticated;

create or replace function public.set_pathway_item_enabled(
  p_kind text,
  p_id uuid,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version_id uuid;
  v_title text;
begin
  if p_kind='section' then
    select pathway_version_id,title into v_version_id,v_title from public.pathway_sections where id=p_id;
    perform app_private.require_draft_pathway_version(v_version_id);
    update public.pathway_sections set is_enabled=p_enabled,updated_at=now() where id=p_id;
  elsif p_kind='step' then
    select ps.pathway_version_id,st.title into v_version_id,v_title
    from public.pathway_steps st join public.pathway_sections ps on ps.id=st.pathway_section_id
    where st.id=p_id;
    perform app_private.require_draft_pathway_version(v_version_id);
    update public.pathway_steps set is_enabled=p_enabled,updated_at=now() where id=p_id;
  else
    raise exception 'Unknown pathway item kind';
  end if;

  perform app_private.record_pathway_admin_event(
    v_version_id,
    case when p_enabled then 'item_enabled' else 'item_disabled' end,
    jsonb_build_object('kind',p_kind,'id',p_id,'title',v_title)
  );
end;
$$;

revoke all on function public.set_pathway_item_enabled(text,uuid,boolean) from public,anon;
grant execute on function public.set_pathway_item_enabled(text,uuid,boolean) to authenticated;

create or replace function public.save_pathway_step_visibility_rule(
  p_step_id uuid,
  p_rule jsonb
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version_id uuid;
  v_title text;
  v_rule jsonb:=coalesce(p_rule,'{}'::jsonb);
  v_source text;
  v_field text;
  v_operator text;
begin
  select ps.pathway_version_id,st.title into v_version_id,v_title
  from public.pathway_steps st
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where st.id=p_step_id;

  if v_version_id is null then raise exception 'Pathway step not found'; end if;
  perform app_private.require_draft_pathway_version(v_version_id);

  if v_rule<>'{}'::jsonb then
    if v_rule ? 'all' or v_rule ? 'any' then
      raise exception 'Grouped rules are reserved for a future builder release';
    end if;

    v_source:=nullif(trim(coalesce(v_rule->>'source','')),'');
    v_field:=nullif(trim(coalesce(v_rule->>'field','')),'');
    v_operator:=coalesce(nullif(trim(coalesce(v_rule->>'operator','')),''),'equals');

    if v_source not in ('getting_acquainted','ministerial_application') then
      raise exception 'Unsupported conditional rule source';
    end if;
    if v_field is null or v_field !~ '^[A-Za-z0-9_.]+$' then
      raise exception 'Invalid conditional rule field';
    end if;
    if v_operator not in ('equals','not_equals','is_true','is_false','is_set','is_not_set') then
      raise exception 'Unsupported conditional rule operator';
    end if;
    if v_operator in ('equals','not_equals') and not (v_rule ? 'value') then
      raise exception 'A comparison value is required';
    end if;
  end if;

  update public.pathway_steps
  set visibility_rule=v_rule,
      updated_at=now()
  where id=p_step_id;

  perform app_private.record_pathway_admin_event(
    v_version_id,
    'step_visibility_rule_updated',
    jsonb_build_object('stepId',p_step_id,'title',v_title,'rule',v_rule)
  );
end;
$$;

revoke all on function public.save_pathway_step_visibility_rule(uuid,jsonb) from public,anon;
grant execute on function public.save_pathway_step_visibility_rule(uuid,jsonb) to authenticated;

create or replace function public.reorder_pathway_sections(
  p_version_id uuid,
  p_section_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_expected int;
  v_supplied int;
begin
  perform app_private.require_draft_pathway_version(p_version_id);

  select count(*) into v_expected
  from public.pathway_sections
  where pathway_version_id=p_version_id
    and archived_at is null;

  select count(distinct x) into v_supplied
  from unnest(coalesce(p_section_ids,'{}'::uuid[])) x;

  if v_expected<>v_supplied then
    raise exception 'Reorder must include every active section exactly once';
  end if;

  if exists(
    select 1
    from unnest(p_section_ids) x
    where not exists(
      select 1
      from public.pathway_sections ps
      where ps.id=x
        and ps.pathway_version_id=p_version_id
        and ps.archived_at is null
    )
  ) then
    raise exception 'Reorder contains a section outside this draft';
  end if;

  update public.pathway_sections ps
  set sort_order=ordered.ordinality*10,
      updated_at=now()
  from unnest(p_section_ids) with ordinality ordered(id,ordinality)
  where ps.id=ordered.id;

  perform app_private.record_pathway_admin_event(
    p_version_id,
    'sections_reordered',
    jsonb_build_object('sectionIds',to_jsonb(p_section_ids))
  );
end;
$$;

create or replace function public.reorder_pathway_steps(
  p_section_id uuid,
  p_step_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version_id uuid;
  v_expected int;
  v_supplied int;
begin
  select pathway_version_id into v_version_id
  from public.pathway_sections
  where id=p_section_id and archived_at is null;

  if v_version_id is null then raise exception 'Section not found'; end if;
  perform app_private.require_draft_pathway_version(v_version_id);

  select count(*) into v_expected
  from public.pathway_steps
  where pathway_section_id=p_section_id
    and archived_at is null;

  select count(distinct x) into v_supplied
  from unnest(coalesce(p_step_ids,'{}'::uuid[])) x;

  if v_expected<>v_supplied then
    raise exception 'Reorder must include every active step exactly once';
  end if;

  if exists(
    select 1
    from unnest(p_step_ids) x
    where not exists(
      select 1
      from public.pathway_steps st
      where st.id=x
        and st.pathway_section_id=p_section_id
        and st.archived_at is null
    )
  ) then
    raise exception 'Reorder contains a step outside this section';
  end if;

  update public.pathway_steps st
  set sort_order=ordered.ordinality*10,
      updated_at=now()
  from unnest(p_step_ids) with ordinality ordered(id,ordinality)
  where st.id=ordered.id;

  perform app_private.record_pathway_admin_event(
    v_version_id,
    'steps_reordered',
    jsonb_build_object('sectionId',p_section_id,'stepIds',to_jsonb(p_step_ids))
  );
end;
$$;

revoke all on function public.reorder_pathway_sections(uuid,uuid[]) from public,anon;
revoke all on function public.reorder_pathway_steps(uuid,uuid[]) from public,anon;
grant execute on function public.reorder_pathway_sections(uuid,uuid[]) to authenticated;
grant execute on function public.reorder_pathway_steps(uuid,uuid[]) to authenticated;

create or replace function public.save_pathway_block(
  p_step_id uuid,
  p_block_id uuid,
  p_block_type text,
  p_content jsonb
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version uuid;
  v_id uuid;
  v_order int;
  v_action text;
begin
  select ps.pathway_version_id into v_version
  from public.pathway_steps st
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where st.id=p_step_id;
  if v_version is null then raise exception 'Step not found'; end if;
  perform app_private.require_draft_pathway_version(v_version);

  if p_block_type not in ('heading','paragraph','image','video','file','link','callout','checklist','acknowledgement') then
    raise exception 'Unsupported content block type';
  end if;

  if p_block_id is null then
    select coalesce(max(sort_order),0)+10 into v_order
    from public.pathway_step_blocks
    where pathway_step_id=p_step_id;

    insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
    values(p_step_id,p_block_type,coalesce(p_content,'{}'::jsonb),v_order)
    returning id into v_id;
    v_action:='content_block_created';
  else
    update public.pathway_step_blocks
    set block_type=p_block_type,content=coalesce(p_content,'{}'::jsonb),updated_at=now()
    where id=p_block_id and pathway_step_id=p_step_id and archived_at is null
    returning id into v_id;
    if v_id is null then raise exception 'Content block not found'; end if;
    v_action:='content_block_updated';
  end if;

  perform app_private.record_pathway_admin_event(
    v_version,
    v_action,
    jsonb_build_object('blockId',v_id,'stepId',p_step_id,'blockType',p_block_type)
  );
  return v_id;
end;
$$;

revoke all on function public.save_pathway_block(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.save_pathway_block(uuid,uuid,text,jsonb) to authenticated;
