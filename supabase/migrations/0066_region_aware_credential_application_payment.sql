-- Region-aware credential application payment action.
-- The public Open Bible credential application payment pages use a region suffix,
-- e.g. /credential-application-payment-east. Applicant region determines the final URL.

create or replace function public.save_pathway_step_action(
  p_step_id uuid,
  p_native_route text default null,
  p_external_url text default null
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version_id uuid;
  v_title text;
  v_native_route text:=nullif(trim(coalesce(p_native_route,'')),'');
  v_external_url text:=nullif(trim(coalesce(p_external_url,'')),'');
  v_config jsonb;
begin
  select ps.pathway_version_id,st.title
    into v_version_id,v_title
  from public.pathway_steps st
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where st.id=p_step_id;

  if v_version_id is null then raise exception 'Pathway step not found'; end if;
  perform app_private.require_draft_pathway_version(v_version_id);

  if v_native_route is not null
    and v_native_route not in (
      '/me/application',
      '/me/uploads',
      '/me/references',
      '/me/doctrine',
      '/me/sit-waiver'
    )
  then
    raise exception 'Unsupported native applicant workflow';
  end if;

  if v_external_url is not null
    and v_external_url !~* '^https://'
  then
    raise exception 'External pathway destinations must use HTTPS';
  end if;

  if v_native_route is not null and v_external_url is not null then
    raise exception 'Choose either a native workflow or an external URL, not both';
  end if;

  select coalesce(config,'{}'::jsonb) into v_config
  from public.pathway_steps
  where id=p_step_id;

  v_config:=v_config - 'nativeRoute' - 'externalUrl' - 'actionKind';

  if v_native_route is not null then
    v_config:=v_config||jsonb_build_object('nativeRoute',v_native_route);
  end if;

  if v_external_url is not null then
    v_config:=v_config||jsonb_build_object('externalUrl',v_external_url);
  end if;

  update public.pathway_steps
  set config=v_config,
      updated_at=now()
  where id=p_step_id;

  perform app_private.record_pathway_admin_event(
    v_version_id,
    'step_action_updated',
    jsonb_build_object(
      'stepId',p_step_id,
      'title',v_title,
      'nativeRoute',v_native_route,
      'externalUrl',v_external_url
    )
  );
end;
$$;

revoke all on function public.save_pathway_step_action(uuid,text,text) from public,anon;
grant execute on function public.save_pathway_step_action(uuid,text,text) to authenticated;

create or replace function public.save_pathway_step_special_action(
  p_step_id uuid,
  p_action_kind text default null
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version_id uuid;
  v_title text;
  v_action_kind text:=nullif(trim(coalesce(p_action_kind,'')),'');
  v_config jsonb;
begin
  select ps.pathway_version_id,st.title
    into v_version_id,v_title
  from public.pathway_steps st
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where st.id=p_step_id;

  if v_version_id is null then raise exception 'Pathway step not found'; end if;
  perform app_private.require_draft_pathway_version(v_version_id);

  if v_action_kind is not null
    and v_action_kind not in ('credential_application_payment')
  then
    raise exception 'Unsupported special pathway action';
  end if;

  select coalesce(config,'{}'::jsonb) into v_config
  from public.pathway_steps
  where id=p_step_id;

  v_config:=v_config - 'nativeRoute' - 'externalUrl' - 'actionKind';

  if v_action_kind is not null then
    v_config:=v_config||jsonb_build_object('actionKind',v_action_kind);
  end if;

  update public.pathway_steps
  set config=v_config,
      updated_at=now()
  where id=p_step_id;

  perform app_private.record_pathway_admin_event(
    v_version_id,
    'step_action_updated',
    jsonb_build_object(
      'stepId',p_step_id,
      'title',v_title,
      'actionKind',v_action_kind
    )
  );
end;
$$;

revoke all on function public.save_pathway_step_special_action(uuid,text) from public,anon;
grant execute on function public.save_pathway_step_special_action(uuid,text) to authenticated;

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
  v_region_code text;
  v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;

  v_application_id:=app_private.current_applicant_pathway_application();
  if v_application_id is null then return null; end if;

  select a.pathway_version_id,r.code
    into v_version_id,v_region_code
  from public.credential_applications a
  left join public.regions r on r.id=a.region_id
  where a.id=v_application_id;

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
            'externalUrl',case
              when st.config->>'actionKind'='credential_application_payment'
                and nullif(v_region_code,'') is not null
              then 'https://www.openbible.org/connect/credentials/credential-application-payment-'||replace(v_region_code,'_','-')
              else nullif(st.config->>'externalUrl','')
            end,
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
  v_action_kind text;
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
    v_action_kind:=nullif(trim(coalesce(v_step.config->>'actionKind','')),'');
    v_link_block_count:=0;

    if v_step.step_type='external_link' then
      select count(*) into v_link_block_count
      from public.pathway_step_blocks b
      where b.pathway_step_id=v_step.step_id
        and b.archived_at is null
        and b.block_type='link'
        and nullif(trim(coalesce(b.content->>'url','')),'') is not null;
    end if;

    if (case when v_native is not null then 1 else 0 end)
       +(case when v_external is not null then 1 else 0 end)
       +(case when v_action_kind is not null then 1 else 0 end) > 1
    then
      v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
        'code','applicant_step_has_multiple_destinations',
        'severity','blocker',
        'sectionId',v_step.section_id,
        'sectionTitle',v_step.section_title,
        'stepId',v_step.step_id,
        'stepTitle',v_step.step_title,
        'message',format('Applicant step "%s" has more than one action destination.',v_step.step_title)
      ));
    elsif v_native is null and v_external is null and v_action_kind is null and v_link_block_count=0 then
      v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
        'code','applicant_step_missing_action_destination',
        'severity','blocker',
        'sectionId',v_step.section_id,
        'sectionTitle',v_step.section_title,
        'stepId',v_step.step_id,
        'stepTitle',v_step.step_title,
        'message',format('Applicant step "%s" does not have a native workflow or external destination.',v_step.step_title)
      ));
    elsif v_action_kind is not null and v_action_kind<>'credential_application_payment' then
      v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(
        'code','unsupported_special_action',
        'severity','blocker',
        'sectionId',v_step.section_id,
        'sectionTitle',v_step.section_title,
        'stepId',v_step.step_id,
        'stepTitle',v_step.step_title,
        'message',format('Applicant step "%s" has an unsupported special action.',v_step.step_title)
      ));
    end if;
  end loop;

  return v_blockers;
end;
$$;

revoke all on function app_private.pathway_action_destination_blockers(uuid) from public,anon,authenticated;
grant execute on function app_private.pathway_action_destination_blockers(uuid) to service_role;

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
    and ps.section_key='credential_application'
    and st.step_key='application_fee';

  if v_step is null then
    raise exception 'Application Fee pathway step not found';
  end if;

  delete from public.pathway_step_blocks where pathway_step_id=v_step;

  update public.pathway_steps
  set
    title='Credential Application Fee',
    description='Pay the $100 credential application fee through the Open Bible payment page for your assigned region.',
    step_type='payment',
    requirement_mode='required',
    visibility_rule='{}'::jsonb,
    config=(coalesce(config,'{}'::jsonb)-'nativeRoute'-'externalUrl')||jsonb_build_object(
      'actionKind','credential_application_payment'
    ),
    updated_at=now()
  where id=v_step;

  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  values
    (v_step,'heading',jsonb_build_object('text','Credential Application Fee'),10),
    (v_step,'paragraph',jsonb_build_object(
      'text','The credential application fee is $100. Use the payment button below to open the Open Bible payment page for the region assigned to your credentialing file.'
    ),20),
    (v_step,'callout',jsonb_build_object(
      'title','Your region determines the payment page',
      'text','The platform selects the correct regional payment page automatically. Payment is confirmed separately by credentialing staff; opening the payment page does not mark this requirement complete.'
    ),30);

  perform app_private.record_pathway_admin_event(
    v_draft,
    'regional_application_payment_configured',
    jsonb_build_object(
      'stepId',v_step,
      'amount',100,
      'actionKind','credential_application_payment',
      'eastExample','https://www.openbible.org/connect/credentials/credential-application-payment-east'
    )
  );
end;
$$;
