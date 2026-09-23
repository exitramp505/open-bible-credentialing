-- Pathway Builder phase 2:
-- published-version corrections, archival controls, content blocks, and master district administration.

alter table public.pathway_versions
  add column if not exists revision_number int not null default 1,
  add column if not exists draft_kind text not null default 'new_version'
    check (draft_kind in ('new_version','correction')),
  add column if not exists source_version_id uuid references public.pathway_versions(id);

alter table public.pathway_versions
  drop constraint if exists pathway_versions_pathway_id_version_label_key;

alter table public.pathway_versions
  add constraint pathway_versions_pathway_label_revision_key
  unique(pathway_id,version_label,revision_number);

alter table public.pathway_sections
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references public.user_accounts(id);

alter table public.pathway_steps
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references public.user_accounts(id);

create table if not exists public.pathway_step_blocks (
  id uuid primary key default gen_random_uuid(),
  pathway_step_id uuid not null references public.pathway_steps(id) on delete cascade,
  block_type text not null check (block_type in (
    'heading','paragraph','image','video','file','link','callout','checklist','acknowledgement'
  )),
  content jsonb not null default '{}'::jsonb,
  sort_order int not null,
  archived_at timestamptz,
  archived_by uuid references public.user_accounts(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(pathway_step_id,sort_order)
);

create table if not exists public.pathway_admin_events (
  id uuid primary key default gen_random_uuid(),
  pathway_version_id uuid references public.pathway_versions(id) on delete set null,
  actor_user_id uuid references public.user_accounts(id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.pathway_step_blocks enable row level security;
alter table public.pathway_admin_events enable row level security;

revoke all on public.pathway_step_blocks from public,anon,authenticated;
revoke all on public.pathway_admin_events from public,anon,authenticated;
grant all on public.pathway_step_blocks to service_role;
grant all on public.pathway_admin_events to service_role;

create or replace function app_private.clone_pathway_version(
  p_source_version_id uuid,
  p_version_label text,
  p_revision_number int,
  p_draft_kind text,
  p_change_notes text,
  p_actor uuid
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_source public.pathway_versions%rowtype;
  v_new uuid;
  v_section record;
  v_new_section uuid;
  v_step record;
  v_new_step uuid;
begin
  select * into v_source from public.pathway_versions where id=p_source_version_id;
  if v_source.id is null then raise exception 'Source pathway version not found'; end if;

  insert into public.pathway_versions(
    pathway_id,version_label,revision_number,status,draft_kind,source_version_id,change_notes,created_by
  ) values(
    v_source.pathway_id,trim(p_version_label),p_revision_number,'draft',p_draft_kind,p_source_version_id,
    nullif(trim(coalesce(p_change_notes,'')),''),p_actor
  ) returning id into v_new;

  for v_section in
    select * from public.pathway_sections
    where pathway_version_id=p_source_version_id
    order by sort_order
  loop
    insert into public.pathway_sections(
      pathway_version_id,section_key,title,description,staff_phase_key,sort_order,is_enabled,
      archived_at,archived_by
    ) values(
      v_new,v_section.section_key,v_section.title,v_section.description,v_section.staff_phase_key,
      v_section.sort_order,v_section.is_enabled,v_section.archived_at,v_section.archived_by
    ) returning id into v_new_section;

    for v_step in
      select * from public.pathway_steps
      where pathway_section_id=v_section.id
      order by sort_order
    loop
      insert into public.pathway_steps(
        pathway_section_id,step_key,title,description,owner_kind,step_type,requirement_mode,
        completion_rule,visibility_rule,config,sort_order,is_enabled,archived_at,archived_by
      ) values(
        v_new_section,v_step.step_key,v_step.title,v_step.description,v_step.owner_kind,v_step.step_type,
        v_step.requirement_mode,v_step.completion_rule,v_step.visibility_rule,v_step.config,
        v_step.sort_order,v_step.is_enabled,v_step.archived_at,v_step.archived_by
      ) returning id into v_new_step;

      insert into public.pathway_step_blocks(
        pathway_step_id,block_type,content,sort_order,archived_at,archived_by
      )
      select v_new_step,block_type,content,sort_order,archived_at,archived_by
      from public.pathway_step_blocks
      where pathway_step_id=v_step.id
      order by sort_order;
    end loop;
  end loop;

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(v_new,p_actor,'draft_created',jsonb_build_object(
    'sourceVersionId',p_source_version_id,
    'versionLabel',trim(p_version_label),
    'revisionNumber',p_revision_number,
    'draftKind',p_draft_kind,
    'note',nullif(trim(coalesce(p_change_notes,'')),'')
  ));

  return v_new;
end;
$$;

revoke all on function app_private.clone_pathway_version(uuid,text,int,text,text,uuid) from public,anon,authenticated;
grant execute on function app_private.clone_pathway_version(uuid,text,int,text,text,uuid) to service_role;

create or replace function public.create_pathway_draft(
  p_version_label text,
  p_change_notes text default null,
  p_source_version_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid:=(select auth.uid());
  v_pathway_id uuid;
  v_source uuid;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.current_user_can_manage_pathways() then
    raise exception 'Only a master administrator can create pathway versions';
  end if;
  if nullif(trim(p_version_label),'') is null then raise exception 'Version label is required'; end if;

  select id into v_pathway_id
  from public.pathway_definitions
  where pathway_key='open_bible_credentials';

  if exists(
    select 1 from public.pathway_versions
    where pathway_id=v_pathway_id and version_label=trim(p_version_label)
  ) then
    raise exception 'That pathway version label already exists. Use a correction revision for a published version.';
  end if;

  if p_source_version_id is not null then
    select id into v_source
    from public.pathway_versions
    where id=p_source_version_id and pathway_id=v_pathway_id;
  else
    select id into v_source
    from public.pathway_versions
    where pathway_id=v_pathway_id and status in ('published','retired')
    order by case status when 'published' then 0 else 1 end,
             published_at desc nulls last,revision_number desc,created_at desc
    limit 1;
  end if;
  if v_source is null then raise exception 'A source pathway version is required'; end if;

  return app_private.clone_pathway_version(
    v_source,trim(p_version_label),1,'new_version',p_change_notes,v_actor
  );
end;
$$;

revoke all on function public.create_pathway_draft(text,text,uuid) from public,anon;
grant execute on function public.create_pathway_draft(text,text,uuid) to authenticated;

create or replace function public.create_pathway_correction_draft(
  p_source_version_id uuid,
  p_change_note text
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid:=(select auth.uid());
  v_source public.pathway_versions%rowtype;
  v_next_revision int;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.current_user_can_manage_pathways() then
    raise exception 'Only a master administrator can correct a published pathway';
  end if;
  if nullif(trim(coalesce(p_change_note,'')),'') is null then
    raise exception 'A correction note is required';
  end if;

  select * into v_source
  from public.pathway_versions
  where id=p_source_version_id and status='published';

  if v_source.id is null then raise exception 'Choose the currently published pathway version'; end if;

  select coalesce(max(revision_number),0)+1 into v_next_revision
  from public.pathway_versions
  where pathway_id=v_source.pathway_id and version_label=v_source.version_label;

  if exists(
    select 1 from public.pathway_versions
    where pathway_id=v_source.pathway_id
      and version_label=v_source.version_label
      and status='draft'
      and draft_kind='correction'
  ) then
    raise exception 'A correction draft already exists for this version';
  end if;

  return app_private.clone_pathway_version(
    v_source,v_source.version_label,v_next_revision,'correction',p_change_note,v_actor
  );
end;
$$;

revoke all on function public.create_pathway_correction_draft(uuid,text) from public,anon;
grant execute on function public.create_pathway_correction_draft(uuid,text) to authenticated;

create or replace function public.publish_pathway_version(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid:=(select auth.uid());
  v_version public.pathway_versions%rowtype;
  v_moved int:=0;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  perform app_private.require_draft_pathway_version(p_version_id);

  select * into v_version from public.pathway_versions where id=p_version_id;

  if not exists(
    select 1 from public.pathway_sections
    where pathway_version_id=p_version_id and archived_at is null and is_enabled
  ) then
    raise exception 'A pathway must contain at least one enabled section before publishing';
  end if;

  if not exists(
    select 1
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=p_version_id
      and ps.archived_at is null and ps.is_enabled
      and st.archived_at is null and st.is_enabled
  ) then
    raise exception 'A pathway must contain at least one enabled step before publishing';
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
      'applicationsUpdated',v_moved
    )
  );
end;
$$;

revoke all on function public.publish_pathway_version(uuid) from public,anon;
grant execute on function public.publish_pathway_version(uuid) to authenticated;

create or replace function public.archive_pathway_item(p_kind text,p_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version uuid;
  v_actor uuid:=(select auth.uid());
begin
  if v_actor is null then raise exception 'Authentication required'; end if;

  if p_kind='section' then
    select pathway_version_id into v_version from public.pathway_sections where id=p_id;
    perform app_private.require_draft_pathway_version(v_version);
    update public.pathway_sections set archived_at=now(),archived_by=v_actor,updated_at=now() where id=p_id;
  elsif p_kind='step' then
    select ps.pathway_version_id into v_version
    from public.pathway_steps st join public.pathway_sections ps on ps.id=st.pathway_section_id
    where st.id=p_id;
    perform app_private.require_draft_pathway_version(v_version);
    update public.pathway_steps set archived_at=now(),archived_by=v_actor,updated_at=now() where id=p_id;
  else
    raise exception 'Unknown pathway item kind';
  end if;

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(v_version,v_actor,'item_archived',jsonb_build_object('kind',p_kind,'id',p_id));
end;
$$;

create or replace function public.restore_pathway_item(p_kind text,p_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version uuid;
  v_actor uuid:=(select auth.uid());
begin
  if v_actor is null then raise exception 'Authentication required'; end if;

  if p_kind='section' then
    select pathway_version_id into v_version from public.pathway_sections where id=p_id;
    perform app_private.require_draft_pathway_version(v_version);
    update public.pathway_sections set archived_at=null,archived_by=null,updated_at=now() where id=p_id;
  elsif p_kind='step' then
    select ps.pathway_version_id into v_version
    from public.pathway_steps st join public.pathway_sections ps on ps.id=st.pathway_section_id
    where st.id=p_id;
    perform app_private.require_draft_pathway_version(v_version);
    update public.pathway_steps set archived_at=null,archived_by=null,updated_at=now() where id=p_id;
  else
    raise exception 'Unknown pathway item kind';
  end if;

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(v_version,v_actor,'item_restored',jsonb_build_object('kind',p_kind,'id',p_id));
end;
$$;

create or replace function public.delete_archived_pathway_item(p_kind text,p_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version uuid;
  v_actor uuid:=(select auth.uid());
  v_archived timestamptz;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;

  if p_kind='section' then
    select pathway_version_id,archived_at into v_version,v_archived
    from public.pathway_sections where id=p_id;
    perform app_private.require_draft_pathway_version(v_version);
    if v_archived is null then raise exception 'Only archived sections can be deleted'; end if;
    delete from public.pathway_sections where id=p_id;
  elsif p_kind='step' then
    select ps.pathway_version_id,st.archived_at into v_version,v_archived
    from public.pathway_steps st join public.pathway_sections ps on ps.id=st.pathway_section_id
    where st.id=p_id;
    perform app_private.require_draft_pathway_version(v_version);
    if v_archived is null then raise exception 'Only archived steps can be deleted'; end if;
    delete from public.pathway_steps where id=p_id;
  else
    raise exception 'Unknown pathway item kind';
  end if;

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(v_version,v_actor,'archived_item_deleted',jsonb_build_object('kind',p_kind,'id',p_id));
end;
$$;

revoke all on function public.archive_pathway_item(text,uuid) from public,anon;
revoke all on function public.restore_pathway_item(text,uuid) from public,anon;
revoke all on function public.delete_archived_pathway_item(text,uuid) from public,anon;
grant execute on function public.archive_pathway_item(text,uuid) to authenticated;
grant execute on function public.restore_pathway_item(text,uuid) to authenticated;
grant execute on function public.delete_archived_pathway_item(text,uuid) to authenticated;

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
  else
    update public.pathway_step_blocks
    set block_type=p_block_type,content=coalesce(p_content,'{}'::jsonb),updated_at=now()
    where id=p_block_id and pathway_step_id=p_step_id and archived_at is null
    returning id into v_id;
    if v_id is null then raise exception 'Content block not found'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.move_pathway_block(
  p_block_id uuid,
  p_direction text
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version uuid;
  v_step uuid;
  v_current int;
  v_target uuid;
  v_target_order int;
begin
  if p_direction not in ('up','down') then raise exception 'Direction must be up or down'; end if;

  select ps.pathway_version_id,b.pathway_step_id,b.sort_order
    into v_version,v_step,v_current
  from public.pathway_step_blocks b
  join public.pathway_steps st on st.id=b.pathway_step_id
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where b.id=p_block_id and b.archived_at is null;

  if v_version is null then raise exception 'Content block not found'; end if;
  perform app_private.require_draft_pathway_version(v_version);

  if p_direction='up' then
    select id,sort_order into v_target,v_target_order
    from public.pathway_step_blocks
    where pathway_step_id=v_step and archived_at is null and sort_order<v_current
    order by sort_order desc limit 1;
  else
    select id,sort_order into v_target,v_target_order
    from public.pathway_step_blocks
    where pathway_step_id=v_step and archived_at is null and sort_order>v_current
    order by sort_order asc limit 1;
  end if;

  if v_target is not null then
    update public.pathway_step_blocks set sort_order=-1 where id=p_block_id;
    update public.pathway_step_blocks set sort_order=v_current where id=v_target;
    update public.pathway_step_blocks set sort_order=v_target_order where id=p_block_id;
  end if;
end;
$$;

create or replace function public.archive_pathway_block(p_block_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version uuid;
begin
  select ps.pathway_version_id into v_version
  from public.pathway_step_blocks b
  join public.pathway_steps st on st.id=b.pathway_step_id
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where b.id=p_block_id;
  perform app_private.require_draft_pathway_version(v_version);
  update public.pathway_step_blocks
  set archived_at=now(),archived_by=(select auth.uid()),updated_at=now()
  where id=p_block_id;
end;
$$;

create or replace function public.restore_pathway_block(p_block_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version uuid;
begin
  select ps.pathway_version_id into v_version
  from public.pathway_step_blocks b
  join public.pathway_steps st on st.id=b.pathway_step_id
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where b.id=p_block_id;
  perform app_private.require_draft_pathway_version(v_version);
  update public.pathway_step_blocks
  set archived_at=null,archived_by=null,updated_at=now()
  where id=p_block_id;
end;
$$;

create or replace function public.delete_archived_pathway_block(p_block_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version uuid;
  v_archived timestamptz;
begin
  select ps.pathway_version_id,b.archived_at into v_version,v_archived
  from public.pathway_step_blocks b
  join public.pathway_steps st on st.id=b.pathway_step_id
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where b.id=p_block_id;
  perform app_private.require_draft_pathway_version(v_version);
  if v_archived is null then raise exception 'Only archived content blocks can be deleted'; end if;
  delete from public.pathway_step_blocks where id=p_block_id;
end;
$$;

revoke all on function public.save_pathway_block(uuid,uuid,text,jsonb) from public,anon;
revoke all on function public.move_pathway_block(uuid,text) from public,anon;
revoke all on function public.archive_pathway_block(uuid) from public,anon;
revoke all on function public.restore_pathway_block(uuid) from public,anon;
revoke all on function public.delete_archived_pathway_block(uuid) from public,anon;
grant execute on function public.save_pathway_block(uuid,uuid,text,jsonb) to authenticated;
grant execute on function public.move_pathway_block(uuid,text) to authenticated;
grant execute on function public.archive_pathway_block(uuid) to authenticated;
grant execute on function public.restore_pathway_block(uuid) to authenticated;
grant execute on function public.delete_archived_pathway_block(uuid) to authenticated;

create or replace function public.current_pathway_builder(p_version_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_pathway public.pathway_definitions%rowtype;
  v_version public.pathway_versions%rowtype;
  v_versions jsonb;
  v_sections jsonb;
  v_archived_sections jsonb;
  v_archived_steps jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.current_user_can_manage_pathways() then
    raise exception 'Only a master administrator can manage the pathway builder';
  end if;

  select * into v_pathway
  from public.pathway_definitions
  where pathway_key='open_bible_credentials'
  limit 1;

  if p_version_id is not null then
    select * into v_version
    from public.pathway_versions
    where id=p_version_id and pathway_id=v_pathway.id;
  else
    select * into v_version
    from public.pathway_versions
    where pathway_id=v_pathway.id
    order by case status when 'draft' then 0 when 'published' then 1 else 2 end,
             revision_number desc,created_at desc
    limit 1;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',pv.id,
    'label',pv.version_label,
    'revisionNumber',pv.revision_number,
    'status',pv.status,
    'draftKind',pv.draft_kind,
    'sourceVersionId',pv.source_version_id,
    'changeNotes',pv.change_notes,
    'publishedAt',pv.published_at,
    'createdAt',pv.created_at
  ) order by
    case pv.status when 'draft' then 0 when 'published' then 1 else 2 end,
    pv.version_label desc,pv.revision_number desc,pv.created_at desc
  ),'[]'::jsonb)
  into v_versions
  from public.pathway_versions pv
  where pv.pathway_id=v_pathway.id;

  select coalesce(jsonb_agg(section_json order by section_order),'[]'::jsonb)
  into v_sections
  from (
    select ps.sort_order as section_order,
      jsonb_build_object(
        'id',ps.id,
        'key',ps.section_key,
        'title',ps.title,
        'description',ps.description,
        'staffPhaseKey',ps.staff_phase_key,
        'sortOrder',ps.sort_order,
        'enabled',ps.is_enabled,
        'steps',coalesce((
          select jsonb_agg(jsonb_build_object(
            'id',st.id,
            'key',st.step_key,
            'title',st.title,
            'description',st.description,
            'ownerKind',st.owner_kind,
            'stepType',st.step_type,
            'requirementMode',st.requirement_mode,
            'sortOrder',st.sort_order,
            'enabled',st.is_enabled,
            'completionRule',st.completion_rule,
            'visibilityRule',st.visibility_rule,
            'config',st.config,
            'blocks',coalesce((
              select jsonb_agg(jsonb_build_object(
                'id',b.id,'blockType',b.block_type,'content',b.content,'sortOrder',b.sort_order
              ) order by b.sort_order)
              from public.pathway_step_blocks b
              where b.pathway_step_id=st.id and b.archived_at is null
            ),'[]'::jsonb),
            'archivedBlocks',coalesce((
              select jsonb_agg(jsonb_build_object(
                'id',b.id,'blockType',b.block_type,'content',b.content,'sortOrder',b.sort_order
              ) order by b.sort_order)
              from public.pathway_step_blocks b
              where b.pathway_step_id=st.id and b.archived_at is not null
            ),'[]'::jsonb)
          ) order by st.sort_order)
          from public.pathway_steps st
          where st.pathway_section_id=ps.id and st.archived_at is null
        ),'[]'::jsonb)
      ) as section_json
    from public.pathway_sections ps
    where ps.pathway_version_id=v_version.id and ps.archived_at is null
  ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',ps.id,'key',ps.section_key,'title',ps.title,'description',ps.description,
    'staffPhaseKey',ps.staff_phase_key,'sortOrder',ps.sort_order,'enabled',ps.is_enabled
  ) order by ps.sort_order),'[]'::jsonb)
  into v_archived_sections
  from public.pathway_sections ps
  where ps.pathway_version_id=v_version.id and ps.archived_at is not null;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',st.id,'key',st.step_key,'title',st.title,'description',st.description,
    'sectionId',ps.id,'sectionTitle',ps.title,'ownerKind',st.owner_kind,'stepType',st.step_type,
    'requirementMode',st.requirement_mode,'sortOrder',st.sort_order,'enabled',st.is_enabled
  ) order by ps.sort_order,st.sort_order),'[]'::jsonb)
  into v_archived_steps
  from public.pathway_steps st
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where ps.pathway_version_id=v_version.id and st.archived_at is not null;

  return jsonb_build_object(
    'pathwayId',v_pathway.id,
    'pathwayKey',v_pathway.pathway_key,
    'pathwayName',v_pathway.name,
    'versions',v_versions,
    'selectedVersion',jsonb_build_object(
      'id',v_version.id,
      'label',v_version.version_label,
      'revisionNumber',v_version.revision_number,
      'status',v_version.status,
      'draftKind',v_version.draft_kind,
      'sourceVersionId',v_version.source_version_id,
      'changeNotes',v_version.change_notes,
      'publishedAt',v_version.published_at,
      'createdAt',v_version.created_at,
      'sections',v_sections,
      'archivedSections',v_archived_sections,
      'archivedSteps',v_archived_steps
    )
  );
end;
$$;

revoke all on function public.current_pathway_builder(uuid) from public,anon;
grant execute on function public.current_pathway_builder(uuid) to authenticated;

create or replace function public.move_pathway_item(
  p_kind text,
  p_id uuid,
  p_direction text
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version_id uuid;
  v_parent_id uuid;
  v_current_order int;
  v_target_id uuid;
  v_target_order int;
begin
  if p_direction not in ('up','down') then raise exception 'Direction must be up or down'; end if;

  if p_kind='section' then
    select pathway_version_id,sort_order into v_version_id,v_current_order
    from public.pathway_sections where id=p_id and archived_at is null;
    if v_version_id is null then raise exception 'Section not found'; end if;
    perform app_private.require_draft_pathway_version(v_version_id);

    if p_direction='up' then
      select id,sort_order into v_target_id,v_target_order
      from public.pathway_sections
      where pathway_version_id=v_version_id and archived_at is null and sort_order<v_current_order
      order by sort_order desc limit 1;
    else
      select id,sort_order into v_target_id,v_target_order
      from public.pathway_sections
      where pathway_version_id=v_version_id and archived_at is null and sort_order>v_current_order
      order by sort_order asc limit 1;
    end if;

    if v_target_id is not null then
      update public.pathway_sections set sort_order=-1 where id=p_id;
      update public.pathway_sections set sort_order=v_current_order where id=v_target_id;
      update public.pathway_sections set sort_order=v_target_order where id=p_id;
    end if;

  elsif p_kind='step' then
    select ps.pathway_version_id,st.pathway_section_id,st.sort_order
      into v_version_id,v_parent_id,v_current_order
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where st.id=p_id and st.archived_at is null;
    if v_version_id is null then raise exception 'Step not found'; end if;
    perform app_private.require_draft_pathway_version(v_version_id);

    if p_direction='up' then
      select id,sort_order into v_target_id,v_target_order
      from public.pathway_steps
      where pathway_section_id=v_parent_id and archived_at is null and sort_order<v_current_order
      order by sort_order desc limit 1;
    else
      select id,sort_order into v_target_id,v_target_order
      from public.pathway_steps
      where pathway_section_id=v_parent_id and archived_at is null and sort_order>v_current_order
      order by sort_order asc limit 1;
    end if;

    if v_target_id is not null then
      update public.pathway_steps set sort_order=-1 where id=p_id;
      update public.pathway_steps set sort_order=v_current_order where id=v_target_id;
      update public.pathway_steps set sort_order=v_target_order where id=p_id;
    end if;
  else
    raise exception 'Unknown pathway item kind';
  end if;
end;
$$;

revoke all on function public.move_pathway_item(text,uuid,text) from public,anon;
grant execute on function public.move_pathway_item(text,uuid,text) to authenticated;

create or replace function public.current_master_district_settings()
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
  if not app_private.user_is_national_admin() then
    raise exception 'Only a master administrator can manage district setup';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'regionId',r.id,
    'regionCode',r.code,
    'regionName',r.name,
    'districtId',d.id,
    'districtCode',d.code,
    'districtName',d.name,
    'active',d.is_active,
    'directors',coalesce((
      select jsonb_agg(jsonb_build_object(
        'userId',x.user_id,
        'name',x.display_name,
        'email',x.email,
        'status',x.assignment_status
      ) order by x.display_name,x.email)
      from (
        select
          ua.id as user_id,
          coalesce(nullif(ua.display_name,''),ua.email) as display_name,
          ua.email,
          'active'::text as assignment_status
        from public.role_assignments ra
        join public.user_accounts ua on ua.id=ra.user_id
        where ra.role_key='district_director'
          and ra.region_id=d.region_id
          and ra.district_id=d.id
          and ra.starts_at<=current_date
          and (ra.ends_at is null or ra.ends_at>=current_date)
          and ua.status='active'

        union all

        select
          null::uuid as user_id,
          coalesce(nullif(sag.display_name,''),sag.email) as display_name,
          sag.email,
          'invited'::text as assignment_status
        from app_private.staff_access_grants sag
        where sag.role_key='district_director'
          and sag.region_id=d.region_id
          and sag.district_id=d.id
          and sag.is_active
          and not exists(
            select 1
            from public.user_accounts ux
            where lower(ux.email)=lower(sag.email)
          )
      ) x
    ),'[]'::jsonb)
  ) order by r.name,d.name),'[]'::jsonb)
  into v_result
  from public.districts d
  join public.regions r on r.id=d.region_id
  where r.is_active;

  return v_result;
end;
$$;

create or replace function public.save_master_district_name(
  p_district_id uuid,
  p_name text
)
returns void
language plpgsql
security definer
set search_path=''
as $$
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.user_is_national_admin() then
    raise exception 'Only a master administrator can manage district setup';
  end if;
  if nullif(trim(coalesce(p_name,'')),'') is null then raise exception 'District name is required'; end if;

  update public.districts
  set name=trim(p_name)
  where id=p_district_id;
  if not found then raise exception 'District not found'; end if;
end;
$$;

revoke all on function public.current_master_district_settings() from public,anon;
revoke all on function public.save_master_district_name(uuid,text) from public,anon;
grant execute on function public.current_master_district_settings() to authenticated;
grant execute on function public.save_master_district_name(uuid,text) to authenticated;
