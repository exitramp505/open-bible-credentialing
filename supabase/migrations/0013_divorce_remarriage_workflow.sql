alter table public.review_assignments drop constraint review_assignments_kind_check;
alter table public.review_assignments add constraint review_assignments_kind_check check (kind = any (array[
  'district_review'::text, 'red_review'::text, 'red_exception_review'::text,
  'doctrinal_review'::text, 'staff_review'::text, 'board_vote'::text, 'national'::text,
  'divorce_remarriage_interview'::text, 'divorce_remarriage_red_review'::text,
  'divorce_remarriage_board_action'::text
]));

create table public.divorce_remarriage_cases (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  person_id uuid not null references public.people(id),
  exception_case_id uuid references public.exception_cases(id) on delete set null,
  subject_type text not null check (subject_type in ('applicant','spouse')),
  subject_name text,
  region_id uuid references public.regions(id),
  status text not null default 'awaiting_assignment' check (status in (
    'required','awaiting_assignment','interview_assigned','interview_in_progress',
    'awaiting_red_review','clarification_requested','board_ready','board_scheduled',
    'regional_action_complete','additional_action_required','resolved_approved',
    'resolved_not_approved','cancelled'
  )),
  owner_red_user_id uuid references public.user_accounts(id),
  assigned_interviewer_user_id uuid references public.user_accounts(id),
  assigned_by_user_id uuid references public.user_accounts(id),
  trigger_source text not null,
  interview_scheduled_at timestamptz,
  interview_started_at timestamptz,
  interview_completed_at timestamptz,
  interview_payload jsonb not null default '{}'::jsonb,
  red_reviewed_at timestamptz,
  board_ready_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(application_id, subject_type)
);

create table public.divorce_remarriage_marriages (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.divorce_remarriage_cases(id) on delete cascade,
  sequence_number int not null check (sequence_number > 0),
  former_spouse_name text,
  married_at date,
  ended_at date,
  ended_by text,
  counseling_sought text,
  circumstances text,
  basis_code text,
  basis_label_snapshot text,
  policy_version text,
  basis_explanation text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(case_id, sequence_number)
);

create table public.divorce_remarriage_reviews (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.divorce_remarriage_cases(id) on delete cascade,
  red_user_id uuid references public.user_accounts(id),
  recommendation text,
  determination_code text,
  determination_label_snapshot text,
  policy_version text,
  notes text,
  reviewed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.board_meetings (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions(id),
  meeting_date date not null,
  meeting_type text not null default 'regional_credentialing',
  status text not null default 'open' check (status in ('draft','open','completed','cancelled')),
  created_by uuid references public.user_accounts(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(region_id, meeting_date, meeting_type)
);

create table public.board_actions (
  id uuid primary key default gen_random_uuid(),
  board_meeting_id uuid not null references public.board_meetings(id) on delete cascade,
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  action_type text not null check (action_type in ('divorce_remarriage','credential')),
  related_case_id uuid references public.divorce_remarriage_cases(id),
  sequence_number int not null default 1 check (sequence_number > 0),
  eligible_voters int check (eligible_voters is null or eligible_voters >= 0),
  members_present int check (members_present is null or members_present >= 0),
  yes_votes int check (yes_votes is null or yes_votes >= 0),
  no_votes int check (no_votes is null or no_votes >= 0),
  abstentions int check (abstentions is null or abstentions >= 0),
  threshold_rule text not null default 'manual_until_policy_configured',
  result text not null default 'pending' check (result in ('pending','approved','not_approved','tabled')),
  recorded_by uuid references public.user_accounts(id),
  recorded_at timestamptz,
  notes text,
  supersedes_action_id uuid references public.board_actions(id),
  created_at timestamptz not null default now(),
  check (members_present is null or coalesce(yes_votes,0)+coalesce(no_votes,0)+coalesce(abstentions,0) <= members_present),
  check ((action_type='divorce_remarriage' and related_case_id is not null) or action_type='credential')
);

create table public.divorce_remarriage_applicant_status (
  case_id uuid primary key references public.divorce_remarriage_cases(id) on delete cascade,
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  subject_type text not null check (subject_type in ('applicant','spouse')),
  public_status text not null,
  updated_at timestamptz not null default now()
);

create index idx_dr_cases_application on public.divorce_remarriage_cases(application_id);
create index idx_dr_cases_region_status on public.divorce_remarriage_cases(region_id,status);
create index idx_dr_cases_interviewer on public.divorce_remarriage_cases(assigned_interviewer_user_id,status);
create index idx_dr_marriages_case on public.divorce_remarriage_marriages(case_id);
create index idx_dr_reviews_case on public.divorce_remarriage_reviews(case_id,reviewed_at desc);
create index idx_board_actions_application on public.board_actions(application_id,created_at desc);
create index idx_board_actions_case on public.board_actions(related_case_id,created_at desc);
create index idx_board_meetings_region_date on public.board_meetings(region_id,meeting_date desc);

alter table public.divorce_remarriage_cases enable row level security;
alter table public.divorce_remarriage_marriages enable row level security;
alter table public.divorce_remarriage_reviews enable row level security;
alter table public.board_meetings enable row level security;
alter table public.board_actions enable row level security;
alter table public.divorce_remarriage_applicant_status enable row level security;

revoke all on public.divorce_remarriage_cases from anon, authenticated;
revoke all on public.divorce_remarriage_marriages from anon, authenticated;
revoke all on public.divorce_remarriage_reviews from anon, authenticated;
revoke all on public.board_meetings from anon, authenticated;
revoke all on public.board_actions from anon, authenticated;
revoke all on public.divorce_remarriage_applicant_status from anon;

grant select on public.divorce_remarriage_cases to authenticated;
grant select, insert, update, delete on public.divorce_remarriage_marriages to authenticated;
grant select on public.divorce_remarriage_reviews to authenticated;
grant select on public.board_meetings to authenticated;
grant select on public.board_actions to authenticated;
grant select on public.divorce_remarriage_applicant_status to authenticated;
grant select, insert, update, delete on public.divorce_remarriage_cases, public.divorce_remarriage_marriages, public.divorce_remarriage_reviews, public.board_meetings, public.board_actions, public.divorce_remarriage_applicant_status to service_role;

create policy dr_cases_select on public.divorce_remarriage_cases for select to authenticated using (
  app_private.user_is_national_admin()
  or app_private.user_has_role('red', region_id)
  or app_private.user_has_role('credentialing_manager', region_id)
  or app_private.user_has_role('regional_administrator', region_id)
  or assigned_interviewer_user_id = (select auth.uid())
);

create policy dr_marriages_select on public.divorce_remarriage_marriages for select to authenticated using (
  exists (select 1 from public.divorce_remarriage_cases c where c.id=case_id and (
    app_private.user_is_national_admin()
    or app_private.user_has_role('red', c.region_id)
    or app_private.user_has_role('credentialing_manager', c.region_id)
    or app_private.user_has_role('regional_administrator', c.region_id)
    or c.assigned_interviewer_user_id=(select auth.uid())
  ))
);
create policy dr_marriages_insert on public.divorce_remarriage_marriages for insert to authenticated with check (
  exists (select 1 from public.divorce_remarriage_cases c where c.id=case_id and (
    app_private.user_is_national_admin()
    or app_private.user_has_role('red', c.region_id)
    or app_private.user_has_role('credentialing_manager', c.region_id)
    or c.assigned_interviewer_user_id=(select auth.uid())
  ))
);
create policy dr_marriages_update on public.divorce_remarriage_marriages for update to authenticated using (
  exists (select 1 from public.divorce_remarriage_cases c where c.id=case_id and (
    app_private.user_is_national_admin()
    or app_private.user_has_role('red', c.region_id)
    or app_private.user_has_role('credentialing_manager', c.region_id)
    or c.assigned_interviewer_user_id=(select auth.uid())
  ))
) with check (
  exists (select 1 from public.divorce_remarriage_cases c where c.id=case_id and (
    app_private.user_is_national_admin()
    or app_private.user_has_role('red', c.region_id)
    or app_private.user_has_role('credentialing_manager', c.region_id)
    or c.assigned_interviewer_user_id=(select auth.uid())
  ))
);
create policy dr_marriages_delete on public.divorce_remarriage_marriages for delete to authenticated using (
  exists (select 1 from public.divorce_remarriage_cases c where c.id=case_id and (
    app_private.user_is_national_admin()
    or app_private.user_has_role('red', c.region_id)
    or app_private.user_has_role('credentialing_manager', c.region_id)
    or c.assigned_interviewer_user_id=(select auth.uid())
  ))
);

create policy dr_reviews_select on public.divorce_remarriage_reviews for select to authenticated using (
  exists (select 1 from public.divorce_remarriage_cases c where c.id=case_id and (
    app_private.user_is_national_admin()
    or app_private.user_has_role('red', c.region_id)
    or app_private.user_has_role('credentialing_manager', c.region_id)
    or app_private.user_has_role('regional_administrator', c.region_id)
  ))
);
create policy board_meetings_select on public.board_meetings for select to authenticated using (
  app_private.user_is_national_admin()
  or app_private.user_has_role('red', region_id)
  or app_private.user_has_role('credentialing_manager', region_id)
  or app_private.user_has_role('regional_administrator', region_id)
);
create policy board_actions_select on public.board_actions for select to authenticated using (
  exists (select 1 from public.board_meetings m where m.id=board_meeting_id and (
    app_private.user_is_national_admin()
    or app_private.user_has_role('red', m.region_id)
    or app_private.user_has_role('credentialing_manager', m.region_id)
    or app_private.user_has_role('regional_administrator', m.region_id)
  ))
);
create policy dr_applicant_status_select on public.divorce_remarriage_applicant_status for select to authenticated using (
  exists (
    select 1 from public.credential_applications a join public.people p on p.id=a.person_id
    where a.id=application_id and p.user_id=(select auth.uid())
  )
  or exists (
    select 1 from public.credential_applications a where a.id=application_id and (
      app_private.user_is_national_admin()
      or app_private.user_has_role('red', coalesce(a.region_id,a.suggested_region_id))
      or app_private.user_has_role('credentialing_manager', coalesce(a.region_id,a.suggested_region_id))
      or app_private.user_has_role('regional_administrator', coalesce(a.region_id,a.suggested_region_id))
    )
  )
);

create or replace function app_private.dr_public_status(p_status text)
returns text language sql immutable set search_path='' as $$
  select case p_status
    when 'required' then 'Review required'
    when 'awaiting_assignment' then 'Interview needs to be assigned'
    when 'interview_assigned' then 'Interview needs to be scheduled'
    when 'interview_in_progress' then 'Interview in progress'
    when 'awaiting_red_review' then 'Regional review in progress'
    when 'clarification_requested' then 'Additional interview information needed'
    when 'board_ready' then 'Regional board action pending'
    when 'board_scheduled' then 'Regional board action pending'
    when 'regional_action_complete' then 'Regional action recorded'
    when 'additional_action_required' then 'Additional review pending'
    when 'resolved_approved' then 'Review complete'
    when 'resolved_not_approved' then 'Regional review complete'
    when 'cancelled' then 'Review not required'
    else 'Review required'
  end;
$$;

create or replace function app_private.sync_dr_applicant_status()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.divorce_remarriage_applicant_status(case_id,application_id,subject_type,public_status,updated_at)
  values(new.id,new.application_id,new.subject_type,app_private.dr_public_status(new.status),now())
  on conflict(case_id) do update set public_status=excluded.public_status, subject_type=excluded.subject_type, updated_at=now();
  return new;
end;
$$;
revoke execute on function app_private.sync_dr_applicant_status() from public, anon, authenticated;

create trigger sync_dr_applicant_status after insert or update of status on public.divorce_remarriage_cases
for each row execute function app_private.sync_dr_applicant_status();

create or replace function app_private.ensure_divorce_remarriage_case(
  p_application_id uuid,
  p_subject_type text,
  p_subject_name text,
  p_trigger_source text,
  p_exception_case_id uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_id uuid;
  v_person_id uuid;
  v_region_id uuid;
  v_red uuid;
  v_created boolean := false;
begin
  if p_subject_type not in ('applicant','spouse') then raise exception 'Invalid D&R subject'; end if;
  select a.person_id, coalesce(a.region_id,a.suggested_region_id) into v_person_id,v_region_id
  from public.credential_applications a where a.id=p_application_id;
  if v_person_id is null then raise exception 'Credential application not found'; end if;
  select ra.user_id into v_red from public.role_assignments ra
  where ra.role_key='red' and ra.region_id is not distinct from v_region_id
    and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
  order by ra.created_at limit 1;

  select id into v_id from public.divorce_remarriage_cases where application_id=p_application_id and subject_type=p_subject_type;
  if v_id is null then
    insert into public.divorce_remarriage_cases(application_id,person_id,exception_case_id,subject_type,subject_name,region_id,status,owner_red_user_id,trigger_source)
    values(p_application_id,v_person_id,p_exception_case_id,p_subject_type,nullif(trim(coalesce(p_subject_name,'')),''),v_region_id,'awaiting_assignment',v_red,p_trigger_source)
    returning id into v_id;
    v_created := true;
  else
    update public.divorce_remarriage_cases set
      exception_case_id=coalesce(exception_case_id,p_exception_case_id),
      subject_name=coalesce(nullif(trim(coalesce(p_subject_name,'')),''),subject_name),
      region_id=coalesce(region_id,v_region_id),
      owner_red_user_id=coalesce(owner_red_user_id,v_red),
      updated_at=now()
    where id=v_id;
  end if;
  if v_created then
    insert into public.audit_events(person_id,application_id,action,details)
    values(v_person_id,p_application_id,'divorce_remarriage_case_created',jsonb_build_object('case_id',v_id,'subject_type',p_subject_type,'trigger_source',p_trigger_source));
  end if;
  return v_id;
end;
$$;
revoke execute on function app_private.ensure_divorce_remarriage_case(uuid,text,text,text,uuid) from public, anon, authenticated;

create or replace function app_private.exception_to_dr_case()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_name text;
begin
  if new.exception_kind='previous_marriage' then
    select coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant') into v_name from public.people p where p.id=new.person_id;
    perform app_private.ensure_divorce_remarriage_case(new.application_id,'applicant',v_name,new.trigger_source,new.id);
  end if;
  return new;
end;
$$;
revoke execute on function app_private.exception_to_dr_case() from public, anon, authenticated;
create trigger exception_to_dr_case after insert on public.exception_cases for each row execute function app_private.exception_to_dr_case();

create or replace function app_private.submission_to_dr_case()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  v_form_key text;
  v_name text;
  v_applicant boolean;
  v_spouse boolean;
begin
  if new.status<>'submitted' then return new; end if;
  select ft.form_key into v_form_key from public.form_templates ft where ft.id=new.form_template_id;
  if v_form_key<>'ministerial_credentials_application' then return new; end if;
  v_applicant := lower(coalesce(new.answers->>'applicantPreviousMarriages',''))='yes';
  v_spouse := lower(coalesce(new.answers->>'spousePreviousMarriages',''))='yes';
  select coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),nullif(new.answers->>'fullName',''),'Applicant') into v_name from public.people p where p.id=new.person_id;
  if v_applicant then
    perform app_private.ensure_divorce_remarriage_case(new.application_id,'applicant',v_name,'ministerial_credentials_application',null);
  end if;
  if v_spouse then
    perform app_private.ensure_divorce_remarriage_case(new.application_id,'spouse',nullif(new.answers->>'spouseName',''),'ministerial_credentials_application',null);
  end if;
  return new;
end;
$$;
revoke execute on function app_private.submission_to_dr_case() from public, anon, authenticated;
create trigger submission_to_dr_case after insert or update of status on public.form_submissions for each row execute function app_private.submission_to_dr_case();

create or replace function app_private.dr_case_audit()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status is distinct from old.status or new.assigned_interviewer_user_id is distinct from old.assigned_interviewer_user_id then
    insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
    values(new.person_id,new.application_id,(select auth.uid()),'divorce_remarriage_case_updated',jsonb_build_object(
      'case_id',new.id,'from_status',old.status,'to_status',new.status,
      'interviewer_changed',new.assigned_interviewer_user_id is distinct from old.assigned_interviewer_user_id
    ));
  end if;
  return new;
end;
$$;
revoke execute on function app_private.dr_case_audit() from public, anon, authenticated;
create trigger dr_case_audit after update on public.divorce_remarriage_cases for each row execute function app_private.dr_case_audit();

create or replace function app_private.dr_marriage_audit()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_case uuid; v_person uuid; v_app uuid; v_seq int;
begin
  v_case:=coalesce(new.case_id,old.case_id); v_seq:=coalesce(new.sequence_number,old.sequence_number);
  select c.person_id,c.application_id into v_person,v_app from public.divorce_remarriage_cases c where c.id=v_case;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_person,v_app,(select auth.uid()),'divorce_remarriage_marriage_'||lower(tg_op),jsonb_build_object('case_id',v_case,'sequence_number',v_seq));
  return coalesce(new,old);
end;
$$;
revoke execute on function app_private.dr_marriage_audit() from public, anon, authenticated;
create trigger dr_marriage_audit after insert or update or delete on public.divorce_remarriage_marriages for each row execute function app_private.dr_marriage_audit();

create or replace function app_private.enforce_board_action_dependency()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_unresolved int;
begin
  if new.action_type='credential' and new.result<>'pending' then
    select count(*) into v_unresolved from public.divorce_remarriage_cases c
    where c.application_id=new.application_id and c.status not in ('resolved_approved','cancelled');
    if v_unresolved>0 then raise exception 'Divorce & Remarriage action must be resolved before credential action can be finalized'; end if;
  end if;
  return new;
end;
$$;
revoke execute on function app_private.enforce_board_action_dependency() from public, anon, authenticated;
create trigger enforce_board_action_dependency before insert or update of result on public.board_actions for each row execute function app_private.enforce_board_action_dependency();

create or replace function app_private.apply_board_action_result()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_person uuid; v_exception uuid;
begin
  if new.action_type='divorce_remarriage' and new.result is distinct from 'pending' then
    select c.person_id,c.exception_case_id into v_person,v_exception from public.divorce_remarriage_cases c where c.id=new.related_case_id;
    if new.result='approved' then
      update public.divorce_remarriage_cases set status='resolved_approved',resolved_at=coalesce(recorded_at,now()),updated_at=now() where id=new.related_case_id;
      if v_exception is not null then update public.exception_cases set status='cleared',resolved_at=now(),resolved_by=new.recorded_by where id=v_exception; end if;
    elsif new.result='not_approved' then
      update public.divorce_remarriage_cases set status='resolved_not_approved',resolved_at=coalesce(recorded_at,now()),updated_at=now() where id=new.related_case_id;
      if v_exception is not null then update public.exception_cases set status='declined',resolved_at=now(),resolved_by=new.recorded_by where id=v_exception; end if;
    elsif new.result='tabled' then
      update public.divorce_remarriage_cases set status='board_ready',updated_at=now() where id=new.related_case_id;
    end if;
  end if;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  select a.person_id,new.application_id,new.recorded_by,'board_action_recorded',jsonb_build_object('board_action_id',new.id,'action_type',new.action_type,'result',new.result,'related_case_id',new.related_case_id)
  from public.credential_applications a where a.id=new.application_id;
  return new;
end;
$$;
revoke execute on function app_private.apply_board_action_result() from public, anon, authenticated;
create trigger apply_board_action_result after insert or update of result on public.board_actions for each row execute function app_private.apply_board_action_result();

create or replace function public.server_dr_assign_interviewer(p_case_id uuid,p_interviewer_user_id uuid,p_actor_user_id uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_app uuid; v_assignment uuid;
begin
  select application_id into v_app from public.divorce_remarriage_cases where id=p_case_id;
  if v_app is null then raise exception 'D&R case not found'; end if;
  update public.review_assignments set status='cancelled',cancelled_at=now(),cancelled_reason='Reassigned'
  where application_id=v_app and kind='divorce_remarriage_interview' and status='pending';
  insert into public.review_assignments(application_id,kind,assignee_user_id,status) values(v_app,'divorce_remarriage_interview',p_interviewer_user_id,'pending') returning id into v_assignment;
  update public.divorce_remarriage_cases set assigned_interviewer_user_id=p_interviewer_user_id,assigned_by_user_id=p_actor_user_id,status='interview_assigned',updated_at=now() where id=p_case_id;
  return v_assignment;
end;
$$;
revoke execute on function public.server_dr_assign_interviewer(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.server_dr_assign_interviewer(uuid,uuid,uuid) to service_role;

create or replace function public.server_dr_record_red_review(p_case_id uuid,p_red_user_id uuid,p_recommendation text,p_determination_code text,p_determination_label text,p_policy_version text,p_notes text,p_mark_board_ready boolean default true)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_review uuid;
begin
  insert into public.divorce_remarriage_reviews(case_id,red_user_id,recommendation,determination_code,determination_label_snapshot,policy_version,notes,reviewed_at)
  values(p_case_id,p_red_user_id,p_recommendation,p_determination_code,p_determination_label,p_policy_version,p_notes,now()) returning id into v_review;
  update public.divorce_remarriage_cases set red_reviewed_at=now(), status=case when p_mark_board_ready then 'board_ready' else 'awaiting_red_review' end, board_ready_at=case when p_mark_board_ready then now() else board_ready_at end, updated_at=now() where id=p_case_id;
  return v_review;
end;
$$;
revoke execute on function public.server_dr_record_red_review(uuid,uuid,text,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.server_dr_record_red_review(uuid,uuid,text,text,text,text,text,boolean) to service_role;

create or replace function public.server_record_board_action(
  p_application_id uuid,p_related_case_id uuid,p_action_type text,p_meeting_date date,
  p_eligible_voters int,p_members_present int,p_yes_votes int,p_no_votes int,p_abstentions int,
  p_result text,p_actor_user_id uuid,p_notes text default null
) returns uuid language plpgsql security invoker set search_path='' as $$
declare v_region uuid; v_meeting uuid; v_action uuid; v_seq int;
begin
  select coalesce(region_id,suggested_region_id) into v_region from public.credential_applications where id=p_application_id;
  if v_region is null then raise exception 'Application region is not assigned'; end if;
  insert into public.board_meetings(region_id,meeting_date,meeting_type,status,created_by)
  values(v_region,p_meeting_date,'regional_credentialing','open',p_actor_user_id)
  on conflict(region_id,meeting_date,meeting_type) do update set updated_at=now()
  returning id into v_meeting;
  select coalesce(max(sequence_number),0)+1 into v_seq from public.board_actions where board_meeting_id=v_meeting and application_id=p_application_id;
  insert into public.board_actions(board_meeting_id,application_id,action_type,related_case_id,sequence_number,eligible_voters,members_present,yes_votes,no_votes,abstentions,result,recorded_by,recorded_at,notes)
  values(v_meeting,p_application_id,p_action_type,p_related_case_id,v_seq,p_eligible_voters,p_members_present,p_yes_votes,p_no_votes,p_abstentions,p_result,p_actor_user_id,now(),p_notes)
  returning id into v_action;
  return v_action;
end;
$$;
revoke execute on function public.server_record_board_action(uuid,uuid,text,date,int,int,int,int,int,text,uuid,text) from public,anon,authenticated;
grant execute on function public.server_record_board_action(uuid,uuid,text,date,int,int,int,int,int,text,uuid,text) to service_role;

create or replace function public.current_applicant_context()
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'applicationId',a.id,'personId',p.id,'displayId',a.display_id,'workflowState',a.workflow_state,
    'regionCode',r.code,'districtName',d.name,
    'name',coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant'),'email',p.email,
    'gettingAcquaintedAnswers',coalesce((select fs.answers from public.form_submissions fs join public.form_templates ft on ft.id=fs.form_template_id where fs.application_id=a.id and ft.form_key='getting_acquainted' order by ft.version desc,fs.updated_at desc limit 1),'{}'::jsonb),
    'applicationFormStatus',(select fs.status from public.form_submissions fs join public.form_templates ft on ft.id=fs.form_template_id where fs.application_id=a.id and ft.form_key='ministerial_credentials_application' order by ft.version desc,fs.updated_at desc limit 1),
    'applicationFormAnswers',coalesce((select fs.answers from public.form_submissions fs join public.form_templates ft on ft.id=fs.form_template_id where fs.application_id=a.id and ft.form_key='ministerial_credentials_application' order by ft.version desc,fs.updated_at desc limit 1),'{}'::jsonb),
    'applicationFormSavedAt',(select fs.last_autosaved_at from public.form_submissions fs join public.form_templates ft on ft.id=fs.form_template_id where fs.application_id=a.id and ft.form_key='ministerial_credentials_application' order by ft.version desc,fs.updated_at desc limit 1),
    'applicationFormSubmittedAt',(select fs.submitted_at from public.form_submissions fs join public.form_templates ft on ft.id=fs.form_template_id where fs.application_id=a.id and ft.form_key='ministerial_credentials_application' order by ft.version desc,fs.updated_at desc limit 1),
    'divorceRemarriage',coalesce((select jsonb_agg(jsonb_build_object('caseId',s.case_id,'subjectType',s.subject_type,'status',s.public_status) order by s.subject_type) from public.divorce_remarriage_applicant_status s where s.application_id=a.id),'[]'::jsonb)
  )
  from public.credential_applications a
  join public.people p on p.id=a.person_id
  left join public.regions r on r.id=a.region_id
  left join public.districts d on d.id=a.district_id
  where p.user_id=(select auth.uid()) and a.workflow_state not in ('withdrawn','declined','archived')
  order by a.created_at desc limit 1;
$$;

select app_private.ensure_divorce_remarriage_case(ec.application_id,'applicant',coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant'),ec.trigger_source,ec.id)
from public.exception_cases ec join public.people p on p.id=ec.person_id
where ec.exception_kind='previous_marriage';