-- Pathway Builder step action destinations.
-- Master Administrators can connect a pathway step to a known native applicant workflow
-- or to an HTTPS external destination without editing raw JSON.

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

  v_config:=v_config - 'nativeRoute' - 'externalUrl';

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
