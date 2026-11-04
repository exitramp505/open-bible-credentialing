-- Credentialing applicant-file lifecycle.
-- Archive is reversible and stops applicant pathway access. Destructive removal
-- requires prior archival, a typed name, National Administrator authorization,
-- and successful private-storage cleanup from the production server function.

-- Hold and Archive are independent reversible states. Preserve the underlying
-- stage when archiving a held applicant, so Restore -> Resume works.
alter table public.credential_applications
  add column if not exists hold_restore_state text;

create or replace function app_private.staff_set_applicant_archive(
  p_application_id uuid,p_archive boolean,p_note text default null
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_file public.credential_applications%rowtype;
  v_region uuid;
  v_actor uuid:=(select auth.uid());
  v_restore text;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  select * into v_file
    from public.credential_applications where id=p_application_id for update;
  if v_file.id is null
    or not app_private.current_staff_can_view_application(p_application_id) then
    raise exception 'Applicant file unavailable';
  end if;
  v_region:=coalesce(v_file.region_id,v_file.suggested_region_id);
  if not (
    app_private.user_is_national_admin()
    or app_private.user_has_role('credentialing_manager',v_region)
  ) then
    raise exception 'A credentialing manager is required for file actions';
  end if;

  if p_archive then
    if v_file.workflow_state='archived' then
      return jsonb_build_object('workflowState','archived','unchanged',true);
    end if;
    if v_file.workflow_state in ('approved','credentialed','awaiting_national') then
      raise exception 'A nationally approved or credentialed file cannot be archived here';
    end if;
    if nullif(trim(coalesce(p_note,'')),'') is null then
      raise exception 'Enter a short reason for archiving this file';
    end if;
    update public.credential_applications
    set prior_workflow_state=v_file.workflow_state,
      workflow_state='archived',updated_at=now()
    where id=p_application_id;
    -- An unused invitation must not create access to a newly archived file.
    update public.application_invites
    set consumed_at=now()
    where application_id=p_application_id and consumed_at is null;
    insert into public.audit_events(
      person_id,application_id,actor_user_id,action,details
    ) values(v_file.person_id,p_application_id,v_actor,'credentialing_file_archived',
      jsonb_build_object('previousState',v_file.workflow_state,'reason',trim(p_note)));
    return jsonb_build_object('workflowState','archived');
  end if;

  if v_file.workflow_state<>'archived' then
    raise exception 'Only an archived file can be restored';
  end if;
  v_restore:=v_file.prior_workflow_state;
  if v_restore is null or v_restore in ('archived','approved','credentialed','awaiting_national') then
    raise exception 'This file has no safe prior stage to restore';
  end if;
  update public.credential_applications
  set workflow_state=v_restore,prior_workflow_state=null,updated_at=now()
  where id=p_application_id;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_file.person_id,p_application_id,v_actor,'credentialing_file_restored',
    jsonb_build_object('restoredState',v_restore));
  return jsonb_build_object('workflowState',v_restore);
end;
$$;
revoke all on function app_private.staff_set_applicant_archive(uuid,boolean,text)
  from public,anon,authenticated;
grant execute on function app_private.staff_set_applicant_archive(uuid,boolean,text)
  to authenticated;

create or replace function public.staff_set_applicant_archive(
  p_application_id uuid,p_archive boolean,p_note text default null
) returns jsonb
language sql security invoker set search_path=''
as $$
  select app_private.staff_set_applicant_archive(
    p_application_id,p_archive,p_note
  );
$$;
revoke all on function public.staff_set_applicant_archive(uuid,boolean,text)
  from public,anon;
grant execute on function public.staff_set_applicant_archive(uuid,boolean,text)
  to authenticated;

-- This action intentionally leaves all applicant progress, forms, and
-- documents untouched, and records the exact prior stage for later resumption.
create or replace function app_private.staff_set_applicant_hold(
  p_application_id uuid,p_hold boolean,p_note text default null
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_file public.credential_applications%rowtype;
  v_region uuid;
  v_actor uuid:=(select auth.uid());
  v_restore text;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  select * into v_file from public.credential_applications
    where id=p_application_id for update;
  if v_file.id is null
    or not app_private.current_staff_can_view_application(p_application_id) then
    raise exception 'Applicant file unavailable';
  end if;
  v_region:=coalesce(v_file.region_id,v_file.suggested_region_id);
  if not (
    app_private.user_is_national_admin()
    or app_private.user_has_role('credentialing_manager',v_region)
  ) then
    raise exception 'A credentialing manager is required for file actions';
  end if;

  if p_hold then
    if v_file.workflow_state='on_hold' then
      return jsonb_build_object('workflowState','on_hold','unchanged',true);
    end if;
    if v_file.workflow_state in ('archived','approved','credentialed','awaiting_national') then
      raise exception 'This file cannot be put on hold at its current stage';
    end if;
    update public.credential_applications
    set hold_restore_state=v_file.workflow_state,
      workflow_state='on_hold',updated_at=now()
    where id=p_application_id;
    -- Prevent an outstanding invitation from bypassing the hold.
    update public.application_invites set consumed_at=now()
    where application_id=p_application_id and consumed_at is null;
    insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
    values(v_file.person_id,p_application_id,v_actor,'credentialing_file_paused',
      jsonb_strip_nulls(jsonb_build_object('previousState',v_file.workflow_state,
        'reason',nullif(trim(coalesce(p_note,'')),''))));
    return jsonb_build_object('workflowState','on_hold');
  end if;

  if v_file.workflow_state<>'on_hold' then
    raise exception 'Only an on-hold applicant can be resumed';
  end if;
  v_restore:=v_file.hold_restore_state;
  if v_restore is null or v_restore in (
    'on_hold','archived','approved','credentialed','awaiting_national'
  ) then
    raise exception 'The previous stage is unavailable; contact your credentialing administrator';
  end if;
  update public.credential_applications
  set workflow_state=v_restore,hold_restore_state=null,updated_at=now()
  where id=p_application_id;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_file.person_id,p_application_id,v_actor,'credentialing_file_resumed',
    jsonb_build_object('restoredState',v_restore));
  return jsonb_build_object('workflowState',v_restore);
end;
$$;
revoke all on function app_private.staff_set_applicant_hold(uuid,boolean,text)
  from public,anon,authenticated;
grant execute on function app_private.staff_set_applicant_hold(uuid,boolean,text)
  to authenticated;

create or replace function public.staff_set_applicant_hold(
  p_application_id uuid,p_hold boolean,p_note text default null
) returns jsonb
language sql security invoker set search_path=''
as $$
  select app_private.staff_set_applicant_hold(p_application_id,p_hold,p_note);
$$;
revoke all on function public.staff_set_applicant_hold(uuid,boolean,text)
  from public,anon;
grant execute on function public.staff_set_applicant_hold(uuid,boolean,text)
  to authenticated;


-- Service-only validation. p_actor_user_id comes from auth.getUser() against
-- the supplied bearer token, NOT from the browser. Never trust this function
-- to a browser-authenticated role.
create or replace function app_private.staff_can_permanently_delete_file(
  p_application_id uuid,p_actor_user_id uuid,p_confirm_name text
) returns boolean
language plpgsql security definer set search_path=''
as $$
declare
  v_file public.credential_applications%rowtype;
  v_name text;
begin
  if not exists(
    select 1
    from public.role_assignments r
    join public.user_accounts ua on ua.id=r.user_id
    where r.user_id=p_actor_user_id
      and ua.status='active'
      and r.role_key='national_administrator'
      and r.region_id is null and r.district_id is null
      and r.starts_at<=current_date
      and (r.ends_at is null or r.ends_at>=current_date)
  ) then
    raise exception 'Only a National Administrator may delete a credentialing file';
  end if;
  select * into v_file
  from public.credential_applications
  where id=p_application_id;
  if v_file.id is null or v_file.workflow_state<>'archived' then
    raise exception 'Archive the applicant file before requesting permanent deletion';
  end if;
  if v_file.prior_workflow_state in ('approved','credentialed','awaiting_national')
    or v_file.credentialed_at is not null then
    raise exception 'A nationally approved or credentialed file cannot be deleted here';
  end if;
  select coalesce(nullif(trim(p.preferred_name),''),p.legal_name)
  into v_name from public.people p where p.id=v_file.person_id;
  if nullif(trim(coalesce(p_confirm_name,'')),'') is null
    or lower(trim(p_confirm_name)) is distinct from lower(trim(v_name)) then
    raise exception 'Type the applicant name exactly to confirm deletion';
  end if;
  return true;
end;
$$;
revoke all on function app_private.staff_can_permanently_delete_file(uuid,uuid,text)
  from public,anon,authenticated;
grant execute on function app_private.staff_can_permanently_delete_file(uuid,uuid,text)
  to service_role;

create or replace function public.server_staff_applicant_delete_manifest(
  p_application_id uuid,p_actor_user_id uuid,p_confirm_name text
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_paths jsonb;
begin
  perform app_private.staff_can_permanently_delete_file(
    p_application_id,p_actor_user_id,p_confirm_name
  );

  select coalesce(jsonb_agg(jsonb_build_object(
    'bucket',o.bucket_id,'path',o.name
  )),'[]'::jsonb) into v_paths
  from storage.objects o
  join public.credential_applications a on a.id=p_application_id
  join public.people p on p.id=a.person_id
  where
    (o.bucket_id='credentialing-uploads'
      and p.user_id is not null
      and o.name like p.user_id::text||'/'||p.id::text||'/'||a.id::text||'/%')
    or (o.bucket_id='credentialing-restricted'
      and o.name like 'background/'||a.id::text||'/%');
  return jsonb_build_object('storageItems',v_paths);
end;
$$;
revoke all on function public.server_staff_applicant_delete_manifest(uuid,uuid,text)
  from public,anon,authenticated;
grant execute on function public.server_staff_applicant_delete_manifest(uuid,uuid,text)
  to service_role;

create or replace function public.server_delete_archived_staff_applicant(
  p_application_id uuid,p_actor_user_id uuid,p_confirm_name text
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_file public.credential_applications%rowtype;
  v_count integer;
begin
  perform app_private.staff_can_permanently_delete_file(
    p_application_id,p_actor_user_id,p_confirm_name
  );
  select * into v_file from public.credential_applications
  where id=p_application_id for update;
  if v_file.id is null or v_file.workflow_state<>'archived' then
    raise exception 'The file is no longer archived';
  end if;

  -- The Storage API deletes physical objects first. Never delete the database
  -- record while related uploads or restricted background reports remain.
  select count(*) into v_count
  from storage.objects o
  join public.people p on p.id=v_file.person_id
  where
    (o.bucket_id='credentialing-uploads' and p.user_id is not null
      and o.name like p.user_id::text||'/'||p.id::text||'/'||v_file.id::text||'/%')
    or (o.bucket_id='credentialing-restricted'
      and o.name like 'background/'||v_file.id::text||'/%');
  if v_count>0 then
    raise exception 'Remove the attached private files before deleting this applicant';
  end if;

  -- These six legacy foreign keys do not cascade. Other application-owned
  -- data (lessons, assessment, packets, reports and references) cascades.
  delete from public.transition_idempotency where application_id=p_application_id;
  delete from public.review_assignments where application_id=p_application_id;
  delete from public.form_submissions where application_id=p_application_id;
  delete from public.exception_cases where application_id=p_application_id;
  delete from public.application_invites where application_id=p_application_id;
  delete from public.audit_events where application_id=p_application_id;
  delete from public.credential_applications where id=p_application_id;

  -- Leave a minimal accountability record without a surviving application
  -- foreign key. The person's shared sign-in/account is deliberately retained.
  insert into public.audit_events(actor_user_id,action,details)
  values(p_actor_user_id,'credentialing_file_deleted',
    jsonb_build_object('deletedApplicationId',p_application_id::text));
  return jsonb_build_object('deleted',true);
end;
$$;
revoke all on function public.server_delete_archived_staff_applicant(uuid,uuid,text)
  from public,anon,authenticated;
grant execute on function public.server_delete_archived_staff_applicant(uuid,uuid,text)
  to service_role;

-- Archive must stop new applicant uploads, replacements and removals even
-- if a previously signed-in applicant still has a browser storage token.
-- Restrictive policies complement existing applicant ownership policies;
-- other storage buckets and service_role housekeeping are unaffected.
drop policy if exists "block_archived_credentialing_upload_insert" on storage.objects;
create policy "block_archived_credentialing_upload_insert"
on storage.objects as restrictive for insert to authenticated
with check(
  bucket_id<>'credentialing-uploads'
  or exists(
    select 1
    from public.credential_applications a
    join public.people p on p.id=a.person_id
    where a.id::text=(storage.foldername(name))[3]
      and p.user_id=(select auth.uid())
      and a.workflow_state not in ('archived','on_hold')
  )
);

drop policy if exists "block_archived_credentialing_upload_update" on storage.objects;
create policy "block_archived_credentialing_upload_update"
on storage.objects as restrictive for update to authenticated
using(
  bucket_id<>'credentialing-uploads'
  or exists(
    select 1
    from public.credential_applications a
    join public.people p on p.id=a.person_id
    where a.id::text=(storage.foldername(name))[3]
      and p.user_id=(select auth.uid())
      and a.workflow_state not in ('archived','on_hold')
  )
)
with check(
  bucket_id<>'credentialing-uploads'
  or exists(
    select 1
    from public.credential_applications a
    join public.people p on p.id=a.person_id
    where a.id::text=(storage.foldername(name))[3]
      and p.user_id=(select auth.uid())
      and a.workflow_state not in ('archived','on_hold')
  )
);

drop policy if exists "block_archived_credentialing_upload_delete" on storage.objects;
create policy "block_archived_credentialing_upload_delete"
on storage.objects as restrictive for delete to authenticated
using(
  bucket_id<>'credentialing-uploads'
  or exists(
    select 1
    from public.credential_applications a
    join public.people p on p.id=a.person_id
    where a.id::text=(storage.foldername(name))[3]
      and p.user_id=(select auth.uid())
      and a.workflow_state not in ('archived','on_hold')
  )
);


-- The existing applicant pathway RPC is also used by lesson completion and
-- server-graded quizzes. A hold therefore disables new lesson submissions,
-- while the staff timeline remains able to inspect existing completions.
create or replace function app_private.current_applicant_pathway_application()
returns uuid
language sql stable security definer set search_path=''
as $$
  select a.id
  from public.credential_applications a
  join public.people p on p.id=a.person_id
  where p.user_id=(select auth.uid())
    and a.workflow_state not in ('withdrawn','declined','archived','on_hold')
  order by a.created_at desc
  limit 1;
$$;
revoke all on function app_private.current_applicant_pathway_application()
  from public,anon,authenticated;
grant execute on function app_private.current_applicant_pathway_application()
  to authenticated;

-- Guard applicant-initiated database writes if they try an old browser
-- bookmark after their pathway has been put on hold. Credentialing staff and
-- trusted service operations are unaffected.
create or replace function app_private.guard_paused_applicant_write()
returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  if (select auth.uid()) is not null
    and exists(
      select 1
      from public.credential_applications a
      join public.people p on p.id=a.person_id
      where a.id=NEW.application_id
        and p.user_id=(select auth.uid())
        and a.workflow_state in ('on_hold','archived')
    ) then
    raise exception 'Your credentialing pathway is on hold. Please contact your credentialing office.';
  end if;
  return NEW;
end;
$$;
revoke all on function app_private.guard_paused_applicant_write()
  from public,anon,authenticated;

drop trigger if exists guard_paused_applicant_form on public.form_submissions;
create trigger guard_paused_applicant_form
  before insert or update on public.form_submissions
  for each row execute function app_private.guard_paused_applicant_write();

drop trigger if exists guard_paused_applicant_step on public.applicant_pathway_step_progress;
create trigger guard_paused_applicant_step
  before insert or update on public.applicant_pathway_step_progress
  for each row execute function app_private.guard_paused_applicant_write();

drop trigger if exists guard_paused_applicant_quiz on app_private.applicant_lesson_quiz_answers;
create trigger guard_paused_applicant_quiz
  before insert or update on app_private.applicant_lesson_quiz_answers
  for each row execute function app_private.guard_paused_applicant_write();

drop trigger if exists guard_paused_applicant_reflection on public.applicant_statement_reflections;
create trigger guard_paused_applicant_reflection
  before insert or update on public.applicant_statement_reflections
  for each row execute function app_private.guard_paused_applicant_write();

drop trigger if exists guard_paused_applicant_reference_draft on public.applicant_reference_drafts;
create trigger guard_paused_applicant_reference_draft
  before insert or update on public.applicant_reference_drafts
  for each row execute function app_private.guard_paused_applicant_write();

drop trigger if exists guard_paused_applicant_doctrine on public.doctrine_attempts;
create trigger guard_paused_applicant_doctrine
  before insert or update on public.doctrine_attempts
  for each row execute function app_private.guard_paused_applicant_write();

drop trigger if exists guard_paused_applicant_uniquely_you on app_private.uniquely_you_reflections;
create trigger guard_paused_applicant_uniquely_you
  before insert or update on app_private.uniquely_you_reflections
  for each row execute function app_private.guard_paused_applicant_write();

drop trigger if exists guard_paused_applicant_life_benefit on app_private.life_benefit_designations;
create trigger guard_paused_applicant_life_benefit
  before insert or update on app_private.life_benefit_designations
  for each row execute function app_private.guard_paused_applicant_write();

drop trigger if exists guard_paused_applicant_sit on app_private.sit_waiver_cases;
create trigger guard_paused_applicant_sit
  before insert or update on app_private.sit_waiver_cases
  for each row execute function app_private.guard_paused_applicant_write();
