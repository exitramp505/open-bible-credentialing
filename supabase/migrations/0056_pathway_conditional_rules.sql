-- Pathway Builder conditional visibility rules.
-- Rules are intentionally small and declarative so Master Administrators can configure them safely.

create or replace function app_private.pathway_rule_source_answers(
  p_application_id uuid,
  p_source text
)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_form_key text;
  v_answers jsonb;
begin
  if p_source='getting_acquainted' then
    v_form_key:='getting_acquainted';
  elsif p_source='ministerial_application' then
    v_form_key:='ministerial_credentials_application';
  else
    return '{}'::jsonb;
  end if;

  select fs.answers into v_answers
  from public.form_submissions fs
  join public.form_templates ft on ft.id=fs.form_template_id
  where fs.application_id=p_application_id
    and ft.form_key=v_form_key
  order by
    case fs.status when 'submitted' then 0 when 'reopened' then 1 else 2 end,
    fs.submitted_at desc nulls last,
    fs.updated_at desc,
    fs.created_at desc
  limit 1;

  return coalesce(v_answers,'{}'::jsonb);
end;
$$;

revoke all on function app_private.pathway_rule_source_answers(uuid,text) from public,anon,authenticated;
grant execute on function app_private.pathway_rule_source_answers(uuid,text) to service_role;

create or replace function app_private.pathway_visibility_rule_matches(
  p_application_id uuid,
  p_rule jsonb
)
returns boolean
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_item jsonb;
  v_answers jsonb;
  v_value jsonb;
  v_operator text;
  v_field text;
  v_source text;
  v_text text;
begin
  if p_rule is null or p_rule='{}'::jsonb then
    return true;
  end if;

  if jsonb_typeof(p_rule->'all')='array' then
    for v_item in select value from jsonb_array_elements(p_rule->'all')
    loop
      if not app_private.pathway_visibility_rule_matches(p_application_id,v_item) then
        return false;
      end if;
    end loop;
    return true;
  end if;

  if jsonb_typeof(p_rule->'any')='array' then
    for v_item in select value from jsonb_array_elements(p_rule->'any')
    loop
      if app_private.pathway_visibility_rule_matches(p_application_id,v_item) then
        return true;
      end if;
    end loop;
    return false;
  end if;

  v_source:=nullif(trim(coalesce(p_rule->>'source','')),'');
  v_field:=nullif(trim(coalesce(p_rule->>'field','')),'');
  v_operator:=coalesce(nullif(trim(coalesce(p_rule->>'operator','')),''),'equals');

  if v_source is null or v_field is null then
    return true;
  end if;

  v_answers:=app_private.pathway_rule_source_answers(p_application_id,v_source);
  v_value:=v_answers #> string_to_array(v_field,'.');
  v_text:=case when v_value is null or v_value='null'::jsonb then null else v_value #>> '{}' end;

  if v_operator='equals' then
    return v_value is not distinct from p_rule->'value';
  elsif v_operator='not_equals' then
    return v_value is distinct from p_rule->'value';
  elsif v_operator='is_true' then
    return v_value='true'::jsonb;
  elsif v_operator='is_false' then
    return v_value='false'::jsonb;
  elsif v_operator='is_set' then
    return v_value is not null
      and v_value<>'null'::jsonb
      and (jsonb_typeof(v_value)<>'string' or nullif(trim(coalesce(v_text,'')),'') is not null);
  elsif v_operator='is_not_set' then
    return v_value is null
      or v_value='null'::jsonb
      or (jsonb_typeof(v_value)='string' and nullif(trim(coalesce(v_text,'')),'') is null);
  end if;

  return false;
end;
$$;

revoke all on function app_private.pathway_visibility_rule_matches(uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.pathway_visibility_rule_matches(uuid,jsonb) to service_role;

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
  v_rule jsonb:=coalesce(p_rule,'{}'::jsonb);
  v_source text;
  v_field text;
  v_operator text;
begin
  select ps.pathway_version_id into v_version_id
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
end;
$$;

revoke all on function public.save_pathway_step_visibility_rule(uuid,jsonb) from public,anon;
grant execute on function public.save_pathway_step_visibility_rule(uuid,jsonb) to authenticated;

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
            and (
              st.requirement_mode<>'conditional'
              or app_private.pathway_visibility_rule_matches(v_application_id,st.visibility_rule)
            )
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

  if v_step.requirement_mode='conditional'
    and not app_private.pathway_visibility_rule_matches(v_application_id,v_step.visibility_rule)
  then
    raise exception 'This conditional pathway step is not currently available';
  end if;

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
