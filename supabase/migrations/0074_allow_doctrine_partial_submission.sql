-- Applicant answers may be partial or intentionally left blank.
-- A completed attempt remains sealed; scoring and staff-oral completeness
-- rules are unchanged. The caller is authenticated by the server endpoint.
create or replace function public.server_submit_doctrine_attempt(
  p_attempt_id uuid,
  p_user_id uuid default null,
  p_actor_user_id uuid default null,
  p_submission_reason text default 'applicant'
)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_attempt public.doctrine_attempts%rowtype;
begin
  select * into v_attempt from public.doctrine_attempts where id=p_attempt_id;
  if v_attempt.id is null then raise exception 'Doctrine attempt not found'; end if;
  if p_user_id is not null and not exists(
    select 1 from public.people p where p.id=v_attempt.person_id and p.user_id=p_user_id
  ) then raise exception 'Doctrine attempt not found'; end if;
  if p_actor_user_id is not null and not app_private.actor_can_review_doctrine(p_actor_user_id,v_attempt.region_id) then
    raise exception 'Not authorized to submit this doctrine attempt';
  end if;
  if v_attempt.mode='oral' and p_actor_user_id is null then
    raise exception 'Oral attempts must be submitted by credentialing staff';
  end if;
  if p_submission_reason='applicant' and (p_user_id is null or p_actor_user_id is not null or v_attempt.mode<>'written') then
    raise exception 'Only the applicant may submit this assessment';
  end if;
  if p_submission_reason='timeout' then
    if p_user_id is null or v_attempt.mode<>'written' or v_attempt.expires_at is null or v_attempt.expires_at>now() then
      raise exception 'This doctrine attempt has not expired';
    end if;
  end if;
  -- Do not force guessed selections or essays. Missing answers are kept blank,
  -- objective scoring awards no points for blanks, and reviewers can record
  -- a one-point non-answer on blank essays.
  if p_submission_reason='staff_oral' and not app_private.doctrine_attempt_is_complete(p_attempt_id) then
    raise exception 'Complete every objective and essay response before submitting the oral assessment';
  end if;
  return app_private.doctrine_finalize_submission(p_attempt_id,p_submission_reason);
end;
$$;
revoke execute on function public.server_submit_doctrine_attempt(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.server_submit_doctrine_attempt(uuid,uuid,uuid,text) to service_role;
