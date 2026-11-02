-- Preserve confidential submitted reference answers while allowing staff to record
-- a distinct, auditable disposition for references that have raised concerns.
-- Submitted/completed statuses are intentionally not modified.

create table app_private.reference_attention_reviews (
  id uuid primary key default gen_random_uuid(),
  reference_request_id uuid not null references public.reference_requests(id) on delete cascade,
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  disposition text not null check (disposition in ('follow_up_required','reviewed_no_follow_up')),
  note text not null check (char_length(trim(note)) between 1 and 1500),
  recorded_by uuid not null references public.user_accounts(id),
  recorded_at timestamptz not null default now()
);

create index reference_attention_reviews_request_idx
  on app_private.reference_attention_reviews(reference_request_id,recorded_at desc,id desc);
create index reference_attention_reviews_application_idx
  on app_private.reference_attention_reviews(application_id,recorded_at desc);

alter table app_private.reference_attention_reviews enable row level security;
revoke all on app_private.reference_attention_reviews from public,anon,authenticated;
grant select,insert on app_private.reference_attention_reviews to service_role;

-- Return the latest staff decision per reference. The underlying review history
-- is append-only; an updated decision never destroys the earlier review.
create or replace function app_private.current_staff_reference_attention_reviews(
  p_application_id uuid default null
)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=(select auth.uid());
begin
  if v_actor is null
     or not exists(select 1 from public.user_accounts ua where ua.id=v_actor and ua.status='active')
  then raise exception 'Active staff sign-in required'; end if;

  if p_application_id is not null
     and not app_private.current_staff_can_view_application(p_application_id)
  then raise exception 'Not authorized for this applicant'; end if;

  return coalesce((
    with latest as (
      select distinct on (review.reference_request_id)
        review.reference_request_id,review.application_id,review.disposition,
        review.note,review.recorded_at,review.recorded_by
      from app_private.reference_attention_reviews review
      where (p_application_id is null or review.application_id=p_application_id)
        and app_private.current_staff_can_view_application(review.application_id)
      order by review.reference_request_id,review.recorded_at desc,review.id desc
    )
    select jsonb_agg(jsonb_build_object(
      'requestId',latest.reference_request_id,
      'disposition',latest.disposition,
      'note',latest.note,
      'recordedAt',latest.recorded_at,
      'recordedBy',coalesce(nullif(ua.display_name,''),ua.email,'Credentialing staff')
    ) order by latest.recorded_at desc)
    from latest
    left join public.user_accounts ua on ua.id=latest.recorded_by
  ),'[]'::jsonb);
end;
$$;

revoke all on function app_private.current_staff_reference_attention_reviews(uuid) from public,anon;
grant execute on function app_private.current_staff_reference_attention_reviews(uuid) to authenticated;

create or replace function public.current_staff_reference_attention_reviews(p_application_id uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  select app_private.current_staff_reference_attention_reviews(p_application_id);
$$;
revoke all on function public.current_staff_reference_attention_reviews(uuid) from public,anon;
grant execute on function public.current_staff_reference_attention_reviews(uuid) to authenticated;

create or replace function app_private.record_staff_reference_attention_review(
  p_request_id uuid,p_disposition text,p_note text
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid:=(select auth.uid());
  v_reference public.reference_requests%rowtype;
  v_region uuid;
  v_district uuid;
  v_now timestamptz:=now();
  v_note text:=trim(coalesce(p_note,''));
begin
  if v_actor is null
     or not exists(select 1 from public.user_accounts ua where ua.id=v_actor and ua.status='active')
  then raise exception 'Active staff sign-in required'; end if;

  select * into v_reference from public.reference_requests
  where id=p_request_id for share;
  if v_reference.id is null then raise exception 'Reference not found'; end if;
  if v_reference.status<>'submitted' then
    raise exception 'Only submitted references can receive a staff review'; end if;

  select coalesce(a.region_id,a.suggested_region_id),
         coalesce(a.district_id,a.suggested_district_id)
  into v_region,v_district
  from public.credential_applications a where a.id=v_reference.application_id;

  if not app_private.current_staff_can_view_application(v_reference.application_id)
    or not (
      app_private.user_is_national_admin()
      or app_private.user_has_role('credentialing_manager',v_region)
      or app_private.user_has_role('regional_administrator',v_region)
      or app_private.user_has_role('red',v_region)
      or (v_district is not null
        and app_private.user_has_role('district_director',v_region,v_district))
    )
  then raise exception 'Not authorized to review this reference'; end if;

  if p_disposition not in ('follow_up_required','reviewed_no_follow_up') then
    raise exception 'Choose a valid review outcome'; end if;
  if char_length(v_note)<1 or char_length(v_note)>1500 then
    raise exception 'Explain your review decision in 1 to 1500 characters'; end if;
  if not exists (
    select 1 from public.reference_submissions submission
    where submission.reference_request_id=v_reference.id
      and exists(
        select 1 from jsonb_each_text(submission.flags) flag
        where flag.value='true'
      )
  ) then
    raise exception 'This reference has no reported concern to review'; end if;

  insert into app_private.reference_attention_reviews
    (reference_request_id,application_id,disposition,note,recorded_by,recorded_at)
  values (v_reference.id,v_reference.application_id,p_disposition,v_note,v_actor,v_now);

  -- Audit a decision without copying confidential reference narrative into
  -- potentially broader applicant-facing workflow or notification payloads.
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values (v_reference.person_id,v_reference.application_id,v_actor,
    'reference_attention_review_recorded',
    jsonb_build_object('request_id',v_reference.id,'disposition',p_disposition));

  return jsonb_build_object(
    'requestId',v_reference.id,
    'disposition',p_disposition,
    'note',v_note,
    'recordedAt',v_now,
    'recordedBy',coalesce(
      (select nullif(ua.display_name,'') from public.user_accounts ua where ua.id=v_actor),
      (select ua.email from public.user_accounts ua where ua.id=v_actor),
      'Credentialing staff'
    )
  );
end;
$$;

revoke all on function app_private.record_staff_reference_attention_review(uuid,text,text) from public,anon;
grant execute on function app_private.record_staff_reference_attention_review(uuid,text,text) to authenticated;

create or replace function public.record_staff_reference_attention_review(
  p_request_id uuid,p_disposition text,p_note text
)
returns jsonb language sql security invoker set search_path='' as $$
  select app_private.record_staff_reference_attention_review(p_request_id,p_disposition,p_note);
$$;
revoke all on function public.record_staff_reference_attention_review(uuid,text,text) from public,anon;
grant execute on function public.record_staff_reference_attention_review(uuid,text,text) to authenticated;
