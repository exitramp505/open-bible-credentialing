-- Admin Pathway Builder foundation
-- Versioned, immutable-after-publish pathway structure with applicant version assignment.

create table public.pathway_definitions (
  id uuid primary key default gen_random_uuid(),
  pathway_key text not null unique,
  name text not null,
  scope text not null default 'national' check (scope in ('national','regional')),
  region_id uuid references public.regions(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope='national' and region_id is null) or (scope='regional' and region_id is not null))
);

create table public.pathway_versions (
  id uuid primary key default gen_random_uuid(),
  pathway_id uuid not null references public.pathway_definitions(id) on delete cascade,
  version_label text not null,
  status text not null default 'draft' check (status in ('draft','published','retired')),
  change_notes text,
  published_at timestamptz,
  published_by uuid references public.user_accounts(id),
  created_by uuid references public.user_accounts(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(pathway_id,version_label)
);

create unique index pathway_one_published_version
  on public.pathway_versions(pathway_id)
  where status='published';

create table public.pathway_sections (
  id uuid primary key default gen_random_uuid(),
  pathway_version_id uuid not null references public.pathway_versions(id) on delete cascade,
  section_key text not null,
  title text not null,
  description text,
  staff_phase_key text not null default 'applicant_requirements'
    check (staff_phase_key in ('entry_approval','applicant_requirements','interview_readiness','regional_decision','national_completion')),
  sort_order int not null,
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(pathway_version_id,section_key),
  unique(pathway_version_id,sort_order)
);

create table public.pathway_steps (
  id uuid primary key default gen_random_uuid(),
  pathway_section_id uuid not null references public.pathway_sections(id) on delete cascade,
  step_key text not null,
  title text not null,
  description text,
  owner_kind text not null default 'applicant'
    check (owner_kind in ('applicant','regional_staff','district_director','red','doctrine_reviewer','interview_team','regional_board','national','system','shared')),
  step_type text not null default 'content'
    check (step_type in ('content','external_link','video','form','upload','payment','acknowledgement','staff_review','approval','background_check','assessment','interview','manual_verification')),
  requirement_mode text not null default 'required'
    check (requirement_mode in ('required','optional','conditional')),
  completion_rule jsonb not null default '{}'::jsonb,
  visibility_rule jsonb not null default '{}'::jsonb,
  config jsonb not null default '{}'::jsonb,
  sort_order int not null,
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(pathway_section_id,step_key),
  unique(pathway_section_id,sort_order)
);

alter table public.credential_applications
  add column pathway_version_id uuid references public.pathway_versions(id);

create index credential_applications_pathway_version_idx
  on public.credential_applications(pathway_version_id);

alter table public.pathway_definitions enable row level security;
alter table public.pathway_versions enable row level security;
alter table public.pathway_sections enable row level security;
alter table public.pathway_steps enable row level security;

revoke all on public.pathway_definitions from public,anon,authenticated;
revoke all on public.pathway_versions from public,anon,authenticated;
revoke all on public.pathway_sections from public,anon,authenticated;
revoke all on public.pathway_steps from public,anon,authenticated;

grant all on public.pathway_definitions to service_role;
grant all on public.pathway_versions to service_role;
grant all on public.pathway_sections to service_role;
grant all on public.pathway_steps to service_role;

create or replace function app_private.current_user_can_manage_pathways()
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select app_private.user_is_national_admin();
$$;

revoke all on function app_private.current_user_can_manage_pathways() from public,anon;
grant execute on function app_private.current_user_can_manage_pathways() to authenticated,service_role;

create or replace function app_private.require_draft_pathway_version(p_version_id uuid)
returns void
language plpgsql
stable
security definer
set search_path=''
as $$
begin
  if not app_private.current_user_can_manage_pathways() then
    raise exception 'Only a master administrator can edit pathway versions';
  end if;
  if not exists(
    select 1 from public.pathway_versions
    where id=p_version_id and status='draft'
  ) then
    raise exception 'Only draft pathway versions can be changed';
  end if;
end;
$$;

revoke all on function app_private.require_draft_pathway_version(uuid) from public,anon,authenticated;
grant execute on function app_private.require_draft_pathway_version(uuid) to service_role;

create or replace function app_private.default_pathway_version_id()
returns uuid
language sql
stable
security definer
set search_path=''
as $$
  select pv.id
  from public.pathway_versions pv
  join public.pathway_definitions pd on pd.id=pv.pathway_id
  where pd.pathway_key='open_bible_credentials'
    and pd.is_active
    and pv.status='published'
  order by pv.published_at desc nulls last,pv.created_at desc
  limit 1;
$$;

revoke all on function app_private.default_pathway_version_id() from public,anon,authenticated;
grant execute on function app_private.default_pathway_version_id() to service_role;

create or replace function app_private.assign_default_pathway_version()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  if new.pathway_version_id is null then
    new.pathway_version_id:=app_private.default_pathway_version_id();
  end if;
  return new;
end;
$$;

drop trigger if exists assign_default_pathway_version on public.credential_applications;
create trigger assign_default_pathway_version
before insert on public.credential_applications
for each row execute function app_private.assign_default_pathway_version();

insert into public.pathway_definitions(pathway_key,name,scope)
values('open_bible_credentials','Open Bible Credentialing Pathway','national')
on conflict(pathway_key) do update set name=excluded.name,updated_at=now();

insert into public.pathway_versions(pathway_id,version_label,status,change_notes,published_at)
select id,'2026.1','published','Initial version captured from the current credentialing pathway and legacy Pathwright order.',now()
from public.pathway_definitions
where pathway_key='open_bible_credentials'
on conflict(pathway_id,version_label) do nothing;

with version as (
  select pv.id
  from public.pathway_versions pv
  join public.pathway_definitions pd on pd.id=pv.pathway_id
  where pd.pathway_key='open_bible_credentials' and pv.version_label='2026.1'
)
insert into public.pathway_sections(pathway_version_id,section_key,title,description,staff_phase_key,sort_order)
select version.id,v.section_key,v.title,v.description,v.staff_phase_key,v.sort_order
from version
cross join (values
  ('pathway_to_credentials','Pathway to Credentials','Orientation to the credentialing pathway and credential levels.','applicant_requirements',10),
  ('our_statements','Our Statements','Open Bible beliefs, official statements, and ministerial standards.','applicant_requirements',20),
  ('credential_application','Credential Application','Application, payment, and required documents.','applicant_requirements',30),
  ('references','References','Applicant reference requests and confirmation.','applicant_requirements',40),
  ('orientation_who_we_are','New Ministers Orientation — Who We Are','Mission, heritage, and beliefs.','applicant_requirements',50),
  ('orientation_how_we_function','New Ministers Orientation — How We Function','Governance and partnership.','applicant_requirements',60),
  ('orientation_how_we_minister','New Ministers Orientation — How We Minister','Mission Venture Plan, Global Missions, and Connections.','applicant_requirements',70),
  ('doctrine','Doctrine','Preparation and doctrinal assessment.','applicant_requirements',80),
  ('open_bible_east','Open Bible East','Regional learning and information.','applicant_requirements',90),
  ('information_forms','Information & Forms','Profiles, screening, beneficiary, and waiver information.','applicant_requirements',100),
  ('whats_next','What''s Next?','Interview and approval process.','interview_readiness',110)
) as v(section_key,title,description,staff_phase_key,sort_order)
on conflict(pathway_version_id,section_key) do nothing;

with version as (
  select pv.id
  from public.pathway_versions pv
  join public.pathway_definitions pd on pd.id=pv.pathway_id
  where pd.pathway_key='open_bible_credentials' and pv.version_label='2026.1'
),
section_ids as (
  select ps.id,ps.section_key
  from public.pathway_sections ps
  join version v on v.id=ps.pathway_version_id
)
insert into public.pathway_steps(
  pathway_section_id,step_key,title,owner_kind,step_type,requirement_mode,sort_order,config
)
select s.id,v.step_key,v.title,v.owner_kind,v.step_type,v.requirement_mode,v.sort_order,v.config
from section_ids s
join (values
  ('pathway_to_credentials','introduction','Introduction to Pathway to Credentials','applicant','content','required',10,'{}'::jsonb),
  ('pathway_to_credentials','credential_levels','Levels of Credentials','applicant','content','required',20,'{}'::jsonb),

  ('our_statements','open_bible_manual','Open Bible Manual','applicant','content','required',10,'{}'::jsonb),
  ('our_statements','our_statements','Our Statements','applicant','content','required',20,'{}'::jsonb),
  ('our_statements','statement_of_faith','Statement of Faith','applicant','content','required',30,'{}'::jsonb),
  ('our_statements','official_statements','Official Statements','applicant','content','required',40,'{}'::jsonb),
  ('our_statements','ministerial_standards','Ministerial Standards','applicant','content','required',50,'{}'::jsonb),

  ('credential_application','before_application','Before you begin','applicant','content','required',10,'{}'::jsonb),
  ('credential_application','ministerial_application','Credential Application','applicant','form','required',20,'{"nativeRoute":"/me/application"}'::jsonb),
  ('credential_application','application_fee','Application Fee','applicant','payment','required',30,'{}'::jsonb),
  ('credential_application','upload_documents','Upload Documents','applicant','upload','required',40,'{"nativeRoute":"/me/uploads"}'::jsonb),

  ('references','submit_references','Submit your three references','applicant','form','required',10,'{"nativeRoute":"/me/references"}'::jsonb),
  ('references','confirm_references','Confirm References','regional_staff','staff_review','required',20,'{}'::jsonb),

  ('orientation_who_we_are','new_minister_orientation','New Minister Orientation','applicant','video','required',10,'{}'::jsonb),
  ('orientation_who_we_are','mission_vision_values','Mission, Vision & Values Orientation','applicant','video','required',20,'{}'::jsonb),
  ('orientation_who_we_are','heritage_horizons','Heritage & Horizons Orientation','applicant','video','required',30,'{}'::jsonb),
  ('orientation_who_we_are','we_believe','We Believe Orientation','applicant','video','required',40,'{}'::jsonb),

  ('orientation_how_we_function','governance','Governance Orientation','applicant','video','required',10,'{}'::jsonb),
  ('orientation_how_we_function','partnership_1','Partnership 1 Orientation','applicant','video','required',20,'{}'::jsonb),
  ('orientation_how_we_function','partnership_2','Partnership 2 Orientation','applicant','video','required',30,'{}'::jsonb),

  ('orientation_how_we_minister','mission_venture_plan','Mission Venture Plan Orientation','applicant','video','required',10,'{}'::jsonb),
  ('orientation_how_we_minister','global_missions','Global Missions Orientation','applicant','video','required',20,'{}'::jsonb),
  ('orientation_how_we_minister','connections','Connections Orientation','applicant','video','required',30,'{}'::jsonb),

  ('doctrine','prepare_doctrine','Prepare for the Assessment','applicant','content','required',10,'{}'::jsonb),
  ('doctrine','doctrinal_exam','Take the Doctrinal Exam','applicant','assessment','required',20,'{"nativeRoute":"/me/doctrine"}'::jsonb),

  ('open_bible_east','pioneering_new_churches','Pioneering New Churches','applicant','content','required',10,'{}'::jsonb),

  ('information_forms','uniquely_you','Take your "Uniquely You Profiler"','applicant','external_link','required',10,'{}'::jsonb),
  ('information_forms','background_screening','Complete Background Screening','shared','background_check','required',20,'{}'::jsonb),
  ('information_forms','life_beneficiary','Life Beneficiary Form','applicant','form','required',30,'{}'::jsonb),
  ('information_forms','sit_waiver','Secular Income Tithe Waiver Explained','applicant','form','conditional',40,'{"nativeRoute":"/me/sit-waiver"}'::jsonb),

  ('whats_next','interview','Interview','interview_team','interview','required',10,'{}'::jsonb),
  ('whats_next','approval_process','Approval Process','applicant','content','required',20,'{}'::jsonb)
) as v(section_key,step_key,title,owner_kind,step_type,requirement_mode,sort_order,config)
  on v.section_key=s.section_key
on conflict(pathway_section_id,step_key) do nothing;

update public.credential_applications
set pathway_version_id=app_private.default_pathway_version_id()
where pathway_version_id is null;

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
             created_at desc
    limit 1;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',pv.id,
    'label',pv.version_label,
    'status',pv.status,
    'changeNotes',pv.change_notes,
    'publishedAt',pv.published_at,
    'createdAt',pv.created_at
  ) order by
    case pv.status when 'draft' then 0 when 'published' then 1 else 2 end,
    pv.created_at desc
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
            'config',st.config
          ) order by st.sort_order)
          from public.pathway_steps st
          where st.pathway_section_id=ps.id
        ),'[]'::jsonb)
      ) as section_json
    from public.pathway_sections ps
    where ps.pathway_version_id=v_version.id
  ) q;

  return jsonb_build_object(
    'pathwayId',v_pathway.id,
    'pathwayKey',v_pathway.pathway_key,
    'pathwayName',v_pathway.name,
    'versions',v_versions,
    'selectedVersion',jsonb_build_object(
      'id',v_version.id,
      'label',v_version.version_label,
      'status',v_version.status,
      'changeNotes',v_version.change_notes,
      'publishedAt',v_version.published_at,
      'createdAt',v_version.created_at,
      'sections',v_sections
    )
  );
end;
$$;

revoke all on function public.current_pathway_builder(uuid) from public,anon;
grant execute on function public.current_pathway_builder(uuid) to authenticated;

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
  v_new uuid;
  v_section record;
  v_new_section uuid;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.current_user_can_manage_pathways() then raise exception 'Only a master administrator can create pathway versions'; end if;
  if nullif(trim(p_version_label),'') is null then raise exception 'Version label is required'; end if;

  select id into v_pathway_id from public.pathway_definitions where pathway_key='open_bible_credentials';
  if p_source_version_id is not null then
    select id into v_source from public.pathway_versions where id=p_source_version_id and pathway_id=v_pathway_id;
  else
    select id into v_source from public.pathway_versions
    where pathway_id=v_pathway_id and status in ('published','retired')
    order by case status when 'published' then 0 else 1 end,published_at desc nulls last,created_at desc
    limit 1;
  end if;
  if v_source is null then raise exception 'A source pathway version is required'; end if;

  insert into public.pathway_versions(pathway_id,version_label,status,change_notes,created_by)
  values(v_pathway_id,trim(p_version_label),'draft',nullif(trim(coalesce(p_change_notes,'')),''),v_actor)
  returning id into v_new;

  for v_section in
    select * from public.pathway_sections where pathway_version_id=v_source order by sort_order
  loop
    insert into public.pathway_sections(
      pathway_version_id,section_key,title,description,staff_phase_key,sort_order,is_enabled
    ) values(
      v_new,v_section.section_key,v_section.title,v_section.description,v_section.staff_phase_key,v_section.sort_order,v_section.is_enabled
    ) returning id into v_new_section;

    insert into public.pathway_steps(
      pathway_section_id,step_key,title,description,owner_kind,step_type,requirement_mode,
      completion_rule,visibility_rule,config,sort_order,is_enabled
    )
    select
      v_new_section,step_key,title,description,owner_kind,step_type,requirement_mode,
      completion_rule,visibility_rule,config,sort_order,is_enabled
    from public.pathway_steps
    where pathway_section_id=v_section.id
    order by sort_order;
  end loop;

  return v_new;
end;
$$;

revoke all on function public.create_pathway_draft(text,text,uuid) from public,anon;
grant execute on function public.create_pathway_draft(text,text,uuid) to authenticated;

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
begin
  perform app_private.require_draft_pathway_version(p_version_id);
  if nullif(trim(p_title),'') is null then raise exception 'Section title is required'; end if;

  if p_section_id is null then
    select coalesce(max(sort_order),0)+10 into v_order from public.pathway_sections where pathway_version_id=p_version_id;
    v_key:=lower(regexp_replace(trim(p_title),'[^a-zA-Z0-9]+','_','g'))||'_'||substr(replace(gen_random_uuid()::text,'-',''),1,6);
    insert into public.pathway_sections(pathway_version_id,section_key,title,description,staff_phase_key,sort_order)
    values(p_version_id,v_key,trim(p_title),nullif(trim(coalesce(p_description,'')),''),p_staff_phase_key,v_order)
    returning id into v_id;
  else
    update public.pathway_sections
    set title=trim(p_title),
        description=nullif(trim(coalesce(p_description,'')),''),
        staff_phase_key=p_staff_phase_key,
        updated_at=now()
    where id=p_section_id and pathway_version_id=p_version_id
    returning id into v_id;
    if v_id is null then raise exception 'Section not found in this draft'; end if;
  end if;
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
  end if;
  return v_id;
end;
$$;

revoke all on function public.save_pathway_step(uuid,uuid,text,text,text,text,text) from public,anon;
grant execute on function public.save_pathway_step(uuid,uuid,text,text,text,text,text) to authenticated;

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
    from public.pathway_sections where id=p_id;
    if v_version_id is null then raise exception 'Section not found'; end if;
    perform app_private.require_draft_pathway_version(v_version_id);

    if p_direction='up' then
      select id,sort_order into v_target_id,v_target_order
      from public.pathway_sections
      where pathway_version_id=v_version_id and sort_order<v_current_order
      order by sort_order desc limit 1;
    else
      select id,sort_order into v_target_id,v_target_order
      from public.pathway_sections
      where pathway_version_id=v_version_id and sort_order>v_current_order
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
    where st.id=p_id;
    if v_version_id is null then raise exception 'Step not found'; end if;
    perform app_private.require_draft_pathway_version(v_version_id);

    if p_direction='up' then
      select id,sort_order into v_target_id,v_target_order
      from public.pathway_steps
      where pathway_section_id=v_parent_id and sort_order<v_current_order
      order by sort_order desc limit 1;
    else
      select id,sort_order into v_target_id,v_target_order
      from public.pathway_steps
      where pathway_section_id=v_parent_id and sort_order>v_current_order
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
begin
  if p_kind='section' then
    select pathway_version_id into v_version_id from public.pathway_sections where id=p_id;
    perform app_private.require_draft_pathway_version(v_version_id);
    update public.pathway_sections set is_enabled=p_enabled,updated_at=now() where id=p_id;
  elsif p_kind='step' then
    select ps.pathway_version_id into v_version_id
    from public.pathway_steps st join public.pathway_sections ps on ps.id=st.pathway_section_id
    where st.id=p_id;
    perform app_private.require_draft_pathway_version(v_version_id);
    update public.pathway_steps set is_enabled=p_enabled,updated_at=now() where id=p_id;
  else
    raise exception 'Unknown pathway item kind';
  end if;
end;
$$;

revoke all on function public.set_pathway_item_enabled(text,uuid,boolean) from public,anon;
grant execute on function public.set_pathway_item_enabled(text,uuid,boolean) to authenticated;

create or replace function public.publish_pathway_version(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid:=(select auth.uid());
  v_pathway_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  perform app_private.require_draft_pathway_version(p_version_id);
  select pathway_id into v_pathway_id from public.pathway_versions where id=p_version_id;

  if not exists(select 1 from public.pathway_sections where pathway_version_id=p_version_id and is_enabled) then
    raise exception 'A pathway must contain at least one enabled section before publishing';
  end if;
  if not exists(
    select 1
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=p_version_id and ps.is_enabled and st.is_enabled
  ) then
    raise exception 'A pathway must contain at least one enabled step before publishing';
  end if;

  update public.pathway_versions
  set status='retired',updated_at=now()
  where pathway_id=v_pathway_id and status='published' and id<>p_version_id;

  update public.pathway_versions
  set status='published',published_at=now(),published_by=v_actor,updated_at=now()
  where id=p_version_id;
end;
$$;

revoke all on function public.publish_pathway_version(uuid) from public,anon;
grant execute on function public.publish_pathway_version(uuid) to authenticated;

create or replace function app_private.current_staff_applicant_queue()
returns jsonb
language plpgsql
stable security definer
set search_path=''
as $$
declare v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not exists(
    select 1 from public.user_accounts ua
    where ua.id=(select auth.uid()) and ua.status='active'
  ) then
    raise exception 'Active staff account required';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'applicationId',a.id,
    'displayId',a.display_id,
    'applicantName',coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant'),
    'email',coalesce(p.email,''),
    'workflowState',a.workflow_state,
    'credentialTypeCode',ct.code,
    'credentialTypeName',ct.name,
    'regionId',coalesce(a.region_id,a.suggested_region_id),
    'regionCode',r.code,
    'regionName',r.name,
    'districtId',coalesce(a.district_id,a.suggested_district_id),
    'districtCode',d.code,
    'districtName',d.name,
    'pathwayVersionId',a.pathway_version_id,
    'pathwayVersionLabel',pv.version_label,
    'submittedAt',a.submitted_getting_acquainted_at,
    'updatedAt',a.updated_at,
    'needsDistrict',(coalesce(a.district_id,a.suggested_district_id) is null),
    'hasOpenException',exists(
      select 1 from public.exception_cases ec
      where ec.application_id=a.id
        and ec.status not in ('resolved','cleared','cancelled')
    ),
    'referencesStatus',(select rs.status from public.reference_sets rs where rs.application_id=a.id limit 1),
    'doctrineStatus',(select da.status from public.doctrine_attempts da where da.application_id=a.id order by da.attempt_number desc limit 1),
    'backgroundStatus',(select bc.status from app_private.background_check_cases bc where bc.application_id=a.id and bc.is_current order by bc.case_number desc limit 1),
    'sitWaiverStatus',(select sw.status from app_private.sit_waiver_cases sw where sw.application_id=a.id limit 1),
    'packetStatus',(select cp.status from app_private.credential_packets cp where cp.application_id=a.id and cp.packet_type='interview' order by cp.version desc limit 1),
    'committeeStatus',(select ic.status from app_private.interview_committees ic where ic.application_id=a.id and ic.status<>'cancelled' order by ic.created_at desc limit 1),
    'interviewStatus',(select s.status from app_private.interview_sessions s where s.application_id=a.id order by s.created_at desc limit 1),
    'drOpenCount',(select count(*) from public.divorce_remarriage_cases dr where dr.application_id=a.id and dr.status not in ('resolved_approved','cancelled')),
    'noteCount',(
      (select count(*) from app_private.applicant_staff_notes n where n.application_id=a.id)
      +(select count(*) from public.audit_events ae where ae.application_id=a.id and ae.details ? 'note' and nullif(trim(ae.details->>'note'),'') is not null)
    )
  ) order by a.updated_at desc,a.created_at desc),'[]'::jsonb) into v_result
  from public.credential_applications a
  join public.people p on p.id=a.person_id
  left join public.credential_types ct on ct.id=a.credential_type_id
  left join public.regions r on r.id=coalesce(a.region_id,a.suggested_region_id)
  left join public.districts d on d.id=coalesce(a.district_id,a.suggested_district_id)
  left join public.pathway_versions pv on pv.id=a.pathway_version_id
  where app_private.current_staff_can_view_application(a.id);

  return v_result;
end;
$$;

create or replace function app_private.current_staff_applicant(p_application_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path=''
as $$
declare v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.current_staff_can_view_application(p_application_id) then return null; end if;
  select jsonb_build_object(
    'applicationId',a.id,'displayId',a.display_id,
    'applicantName',coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant'),
    'email',coalesce(p.email,''),'phone',coalesce(p.phone,''),'workflowState',a.workflow_state,
    'priorWorkflowState',a.prior_workflow_state,'submittedAt',a.submitted_getting_acquainted_at,'updatedAt',a.updated_at,
    'credentialTypeId',a.credential_type_id,'credentialTypeCode',ct.code,'credentialTypeName',ct.name,
    'regionId',coalesce(a.region_id,a.suggested_region_id),'regionCode',r.code,'regionName',r.name,
    'districtId',coalesce(a.district_id,a.suggested_district_id),'districtCode',d.code,'districtName',d.name,
    'pathwayVersionId',a.pathway_version_id,'pathwayVersionLabel',pv.version_label,
    'gettingAcquaintedAnswers',coalesce((select fs.answers from public.form_submissions fs join public.form_templates ft on ft.id=fs.form_template_id where fs.application_id=a.id and ft.form_key='getting_acquainted' and fs.status='submitted' order by fs.submitted_at desc nulls last,fs.created_at desc limit 1),'{}'::jsonb),
    'hasOpenException',exists(select 1 from public.exception_cases ec where ec.application_id=a.id and ec.status not in ('resolved','cleared','cancelled')),
    'exceptionKinds',coalesce((select jsonb_agg(jsonb_build_object('kind',ec.exception_kind,'status',ec.status,'triggerSource',ec.trigger_source) order by ec.created_at) from public.exception_cases ec where ec.application_id=a.id),'[]'::jsonb),
    'districtOptions',coalesce((select jsonb_agg(jsonb_build_object('id',dx.id,'code',dx.code,'name',dx.name) order by dx.code) from public.districts dx where dx.region_id=coalesce(a.region_id,a.suggested_region_id) and dx.is_active),'[]'::jsonb),
    'credentialTypeOptions',coalesce((select jsonb_agg(jsonb_build_object('id',cx.id,'code',cx.code,'name',cx.name) order by cx.name) from public.credential_types cx where cx.is_active),'[]'::jsonb),
    'referencesStatus',(select rs.status from public.reference_sets rs where rs.application_id=a.id limit 1),
    'doctrineStatus',(select da.status from public.doctrine_attempts da where da.application_id=a.id order by da.attempt_number desc limit 1),
    'history',coalesce((select jsonb_agg(jsonb_build_object('action',ae.action,'at',ae.created_at,'details',ae.details) order by ae.created_at desc) from public.audit_events ae where ae.application_id=a.id),'[]'::jsonb)
  ) into v_result
  from public.credential_applications a
  join public.people p on p.id=a.person_id
  left join public.credential_types ct on ct.id=a.credential_type_id
  left join public.regions r on r.id=coalesce(a.region_id,a.suggested_region_id)
  left join public.districts d on d.id=coalesce(a.district_id,a.suggested_district_id)
  left join public.pathway_versions pv on pv.id=a.pathway_version_id
  where a.id=p_application_id;
  return v_result;
end;
$$;

revoke all on function app_private.current_staff_applicant_queue() from public,anon;
grant execute on function app_private.current_staff_applicant_queue() to authenticated;
revoke all on function app_private.current_staff_applicant(uuid) from public,anon;
grant execute on function app_private.current_staff_applicant(uuid) to authenticated;
