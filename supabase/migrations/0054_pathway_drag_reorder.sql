-- Drag/reorder support for Pathway Builder drafts.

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
end;
$$;

revoke all on function public.reorder_pathway_sections(uuid,uuid[]) from public,anon;
revoke all on function public.reorder_pathway_steps(uuid,uuid[]) from public,anon;
grant execute on function public.reorder_pathway_sections(uuid,uuid[]) to authenticated;
grant execute on function public.reorder_pathway_steps(uuid,uuid[]) to authenticated;
