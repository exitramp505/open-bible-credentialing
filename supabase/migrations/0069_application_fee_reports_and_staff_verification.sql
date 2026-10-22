-- Applicant fee reports are NOT proof of payment. Only scoped credentialing staff
-- may verify the payment by checking the separate Open Bible payment system.
-- This is additive and does not alter the external payment page.
create table public.application_fee_reviews (
  application_id uuid primary key references public.credential_applications(id) on delete cascade,
  status text not null default 'reported' check (status in ('reported','verified','needs_follow_up')),
  reported_by uuid references public.user_accounts(id),
  reported_at timestamptz,
  verified_by uuid references public.user_accounts(id),
  verified_at timestamptz,
  reviewed_at timestamptz,
  staff_note text,
  updated_at timestamptz not null default now()
);
alter table public.application_fee_reviews enable row level security;
revoke all on public.application_fee_reviews from public,anon,authenticated;
grant select,insert,update,delete on public.application_fee_reviews to service_role;

create or replace function app_private.can_manage_application_fee(p_application_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.credential_applications a
    join public.user_accounts u on u.id=(select auth.uid()) and u.status='active'
    where a.id=p_application_id and (
      app_private.user_is_national_admin()
      or app_private.user_has_role('credentialing_manager',a.region_id)
      or app_private.user_has_role('regional_administrator',a.region_id)
      or app_private.user_has_role('red',a.region_id)
    )
  );
$$;
revoke all on function app_private.can_manage_application_fee(uuid) from public,anon,authenticated;
grant execute on function app_private.can_manage_application_fee(uuid) to service_role;

create or replace function public.current_applicant_fee_status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_id uuid; v_review public.application_fee_reviews%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Sign in to view this requirement'; end if;
  v_id:=app_private.current_applicant_pathway_application();
  if v_id is null then raise exception 'No active credentialing application'; end if;
  select * into v_review from public.application_fee_reviews where application_id=v_id;
  return jsonb_build_object(
    'status',case when v_review.application_id is null then 'not_reported' else v_review.status end,
    'reportedAt',v_review.reported_at,
    'verifiedAt',v_review.verified_at,
    'staffNote',case when v_review.status='needs_follow_up' then v_review.staff_note else null end
  );
end;
$$;
revoke all on function public.current_applicant_fee_status() from public,anon;
grant execute on function public.current_applicant_fee_status() to authenticated;

create or replace function public.report_applicant_fee_payment()
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_status text; v_version uuid;
begin
  if (select auth.uid()) is null then raise exception 'Sign in to report payment'; end if;
  v_id:=app_private.current_applicant_pathway_application();
  if v_id is null then raise exception 'No active credentialing application'; end if;
  select a.pathway_version_id into v_version from public.credential_applications a where a.id=v_id;
  if not exists (
    select 1 from public.pathway_sections ps join public.pathway_steps st on st.pathway_section_id=ps.id
    where ps.pathway_version_id=v_version and ps.section_key='credential_application'
      and st.step_key='application_fee' and st.step_type='payment' and st.is_enabled and st.archived_at is null
  ) then raise exception 'Application fee requirement is not available'; end if;

  insert into public.application_fee_reviews(application_id,status,reported_by,reported_at,updated_at)
  values(v_id,'reported',(select auth.uid()),now(),now())
  on conflict(application_id) do update
    set status='reported',reported_by=excluded.reported_by,reported_at=now(),
        updated_at=now(),staff_note=null
    where public.application_fee_reviews.status<>'verified';

  select status into v_status from public.application_fee_reviews where application_id=v_id;
  insert into public.audit_events(application_id,actor_user_id,action,details)
  values(v_id,(select auth.uid()),'application_fee_reported',jsonb_build_object('status',v_status));
  return jsonb_build_object('status',v_status);
end;
$$;
revoke all on function public.report_applicant_fee_payment() from public,anon;
grant execute on function public.report_applicant_fee_payment() to authenticated;

create or replace function public.current_staff_fee_status(p_application_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_review public.application_fee_reviews%rowtype;
begin
  if not app_private.can_manage_application_fee(p_application_id) then raise exception 'Not authorized for this application'; end if;
  select * into v_review from public.application_fee_reviews where application_id=p_application_id;
  return jsonb_build_object(
    'status',case when v_review.application_id is null then 'not_reported' else v_review.status end,
    'reportedAt',v_review.reported_at,'verifiedAt',v_review.verified_at,
    'staffNote',v_review.staff_note
  );
end;
$$;
revoke all on function public.current_staff_fee_status(uuid) from public,anon;
grant execute on function public.current_staff_fee_status(uuid) to authenticated;

create or replace function public.staff_review_application_fee(p_application_id uuid,p_action text,p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_note text := nullif(trim(coalesce(p_note,'')),''); v_status text; v_version uuid;
begin
  if not app_private.can_manage_application_fee(p_application_id) then raise exception 'Not authorized for this application'; end if;
  if p_action not in ('verify','needs_follow_up') then raise exception 'Unsupported fee review action'; end if;
  if p_action='needs_follow_up' and v_note is null then raise exception 'A follow-up note is required'; end if;
  if length(coalesce(v_note,''))>1500 then raise exception 'The note is too long'; end if;
  select pathway_version_id into v_version from public.credential_applications where id=p_application_id;

  if p_action='verify' then
    insert into public.application_fee_reviews(application_id,status,verified_by,verified_at,reviewed_at,staff_note,updated_at)
    values(p_application_id,'verified',(select auth.uid()),now(),now(),v_note,now())
    on conflict(application_id) do update set status='verified',verified_by=excluded.verified_by,
      verified_at=now(),reviewed_at=now(),staff_note=excluded.staff_note,updated_at=now();

    insert into public.applicant_pathway_step_progress(
      application_id,section_key,step_key,status,completed_by,completed_at,updated_at
    ) values(p_application_id,'credential_application','application_fee','complete',(select auth.uid()),now(),now())
    on conflict(application_id,section_key,step_key) do update set
      status='complete',completed_by=excluded.completed_by,completed_at=now(),updated_at=now();
    v_status:='verified';
  else
    insert into public.application_fee_reviews(application_id,status,reviewed_at,staff_note,updated_at)
    values(p_application_id,'needs_follow_up',now(),v_note,now())
    on conflict(application_id) do update set status='needs_follow_up',
      verified_by=null,verified_at=null,reviewed_at=now(),staff_note=excluded.staff_note,updated_at=now();
    delete from public.applicant_pathway_step_progress
    where application_id=p_application_id and section_key='credential_application' and step_key='application_fee';
    v_status:='needs_follow_up';
  end if;

  insert into public.audit_events(application_id,actor_user_id,action,details)
  values(p_application_id,(select auth.uid()),'application_fee_'||v_status,jsonb_build_object('note',v_note));
  return jsonb_build_object('status',v_status);
end;
$$;
revoke all on function public.staff_review_application_fee(uuid,text,text) from public,anon;
grant execute on function public.staff_review_application_fee(uuid,text,text) to authenticated;
