create or replace function app_private.apply_board_action_result()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_person uuid; v_exception uuid;
begin
  if new.action_type='divorce_remarriage' and new.result is distinct from 'pending' then
    select c.person_id,c.exception_case_id into v_person,v_exception from public.divorce_remarriage_cases c where c.id=new.related_case_id;
    if new.result='approved' then
      update public.divorce_remarriage_cases set status='resolved_approved',resolved_at=coalesce(new.recorded_at,now()),updated_at=now() where id=new.related_case_id;
      if v_exception is not null then update public.exception_cases set status='cleared',resolved_at=now(),resolved_by=new.recorded_by where id=v_exception; end if;
    elsif new.result='not_approved' then
      update public.divorce_remarriage_cases set status='resolved_not_approved',resolved_at=coalesce(new.recorded_at,now()),updated_at=now() where id=new.related_case_id;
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
